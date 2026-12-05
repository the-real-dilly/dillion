package com.dillygaming.adminauth.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * Gives a player a holding in a Dilly Exchange stock by editing their Exchange cloud save
 * (dilly_cloud_saves, game "dilly-exchange", payload.longs[TICKER] = {shares, avgCost}).
 *
 * The share count is a percentage of the stock's total shares (sharesBillion from the live
 * exchange). The save is stamped updatedByDevice = "Dilly Admin" with revision + 1, so an open
 * game that tries to upload its older copy gets 409 from dilly-auth and loads this one instead.
 */
@Service
public class ExchangeGrantService {

    public static final String GAME_ID = "dilly-exchange";
    /** Must match CloudSaveController.ADMIN_DEVICE in dilly-auth. */
    public static final String ADMIN_DEVICE = "Dilly Admin";

    private final AdminDb db;
    private final ExchangeBridgeClient bridge;
    private final ObjectMapper mapper = new ObjectMapper();

    public ExchangeGrantService(AdminDb db, ExchangeBridgeClient bridge) {
        this.db = db;
        this.bridge = bridge;
    }

    public record Grant(String username, String ticker, double percent, long shares, double price, long revision,
                        long previousShares) {}

    /** Shares for `percent`% of a stock with `sharesBillion` billion shares in total. */
    static long sharesFor(double percent, double sharesBillion) {
        return Math.round(percent / 100.0 * sharesBillion * 1_000_000_000d);
    }

    public Grant grant(String username, String tickerRaw, double percent) throws Exception {
        String user = username == null ? "" : username.trim();
        if (user.startsWith("@")) user = user.substring(1);
        String ticker = tickerRaw == null ? "" : tickerRaw.trim().replace("$", "").toUpperCase(Locale.ROOT);
        if (user.isEmpty()) throw new IllegalArgumentException("Enter the player's username.");
        if (!ticker.matches("[A-Z0-9]{1,8}")) throw new IllegalArgumentException("Enter a ticker such as DLAI.");
        if (!(percent > 0 && percent <= 100)) throw new IllegalArgumentException("Percent must be more than 0 and at most 100.");

        // total shares + price from the live exchange
        ExchangeBridgeClient.BridgeResult st = bridge.get("/internal/admin/state");
        if (st.error() != null || st.body() == null) {
            throw new IllegalStateException("Exchange unreachable: " + (st.error() != null ? st.error() : "no state"));
        }
        JsonNode stock = null;
        for (JsonNode s : st.body().path("stocks")) {
            if (ticker.equals(s.path("ticker").asText())) { stock = s; break; }
        }
        if (stock == null) throw new IllegalArgumentException("No stock $" + ticker + " on the exchange.");
        double sharesBillion = stock.path("sharesBillion").asDouble(0);
        double price = stock.path("price").asDouble(0);
        if (sharesBillion <= 0) throw new IllegalStateException("$" + ticker + " reports no share count.");
        long shares = sharesFor(percent, sharesBillion);

        try (Connection c = db.connection()) {
            c.setAutoCommit(false);
            String userId;
            String display;
            try (PreparedStatement ps = c.prepareStatement(
                "SELECT id, username FROM dilly_users WHERE username_lower = ?")) {
                ps.setString(1, user.toLowerCase(Locale.ROOT));
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) throw new IllegalArgumentException("No Dilly ID account named '" + user + "'.");
                    userId = rs.getString(1);
                    display = rs.getString(2);
                }
            }
            String payload;
            long revision;
            try (PreparedStatement ps = c.prepareStatement(
                "SELECT payload_json, revision FROM dilly_cloud_saves WHERE user_id = ? AND game_id = ? FOR UPDATE")) {
                ps.setString(1, userId);
                ps.setString(2, GAME_ID);
                try (ResultSet rs = ps.executeQuery()) {
                    if (!rs.next()) {
                        throw new IllegalArgumentException(display + " has no Dilly Exchange save yet: open the Exchange "
                            + "signed in as " + display + " once (it saves to the cloud), then try again.");
                    }
                    payload = rs.getString(1);
                    revision = rs.getLong(2);
                }
            }
            JsonNode root = mapper.readTree(payload);
            if (!(root instanceof ObjectNode obj)) throw new IllegalStateException("The save is not a JSON object.");
            ObjectNode longs = obj.has("longs") && obj.get("longs").isObject()
                ? (ObjectNode) obj.get("longs") : obj.putObject("longs");
            long previous = longs.path(ticker).path("shares").asLong(0);
            ObjectNode pos = longs.putObject(ticker);
            pos.put("shares", shares);
            pos.put("avgCost", Math.round(price * 100.0) / 100.0);
            obj.put("savedAt", Instant.now().toEpochMilli());

            long next = revision + 1;
            try (PreparedStatement ps = c.prepareStatement(
                "UPDATE dilly_cloud_saves SET payload_json = ?, revision = ?, updated_by_device = ?, updated_at = ? "
                    + "WHERE user_id = ? AND game_id = ?")) {
                ps.setString(1, mapper.writeValueAsString(obj));
                ps.setLong(2, next);
                ps.setString(3, ADMIN_DEVICE);
                ps.setTimestamp(4, Timestamp.from(Instant.now()));
                ps.setString(5, userId);
                ps.setString(6, GAME_ID);
                ps.executeUpdate();
            }
            c.commit();
            return new Grant(display, ticker, percent, shares, price, next, previous);
        }
    }

    public static Map<String, Object> toJson(Grant g) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ok", true);
        m.put("username", g.username());
        m.put("ticker", g.ticker());
        m.put("percent", g.percent());
        m.put("shares", g.shares());
        m.put("previousShares", g.previousShares());
        m.put("price", g.price());
        m.put("value", Math.round(g.shares() * g.price()));
        m.put("revision", g.revision());
        return m;
    }
}
