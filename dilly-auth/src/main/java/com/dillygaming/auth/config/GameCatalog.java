package com.dillygaming.auth.config;

import java.util.List;
import org.springframework.stereotype.Component;

/**
 * Canonical game cloud-save support matrix for Dilly Gaming accounts.
 * Empire Tycoon & Dilly Exchange (DX) have full multi-device cloud sync;
 * all other flagship titles are explicitly advertised as "Coming Soon".
 */
@Component
public class GameCatalog {

    public record GameSupport(
        String id,
        String name,
        String icon,
        String status,
        String description
    ) {}

    private static final List<GameSupport> GAMES = List.of(
        new GameSupport(
            "empire-tycoon",
            "Empire Tycoon",
            "🏛️",
            "active",
            "Full multi-device cloud sync: Cash, 27 businesses, 3D city districts, EP Vault, suits & Space Economy."
        ),
        new GameSupport(
            "dilly-exchange",
            "Dilly Exchange (DX) & DillyCast",
            "📈",
            "active",
            "Full multi-device cloud sync: Buying power, stock longs/shorts, Tycoon IPO stakes & DillyCast contracts."
        ),
        new GameSupport(
            "rome-royale",
            "Imperium Royale",
            "⚔️",
            "coming_soon",
            "Cross-device decks, trophies & Roman Arena progression — Coming Soon!"
        ),
        new GameSupport(
            "dilly-strike",
            "Dilly Strike",
            "🎯",
            "coming_soon",
            "Unified ranked loadouts & career stats sync — Coming Soon!"
        ),
        new GameSupport(
            "dillyverse",
            "DillyVerse",
            "🧊",
            "coming_soon",
            "Cloud voxel world backups & inventories — Coming Soon!"
        ),
        new GameSupport(
            "dilly-gone-mad",
            "Dilly Gone Mad",
            "🎬",
            "coming_soon",
            "Los Pepinos & Tomato Island garage/story sync — Coming Soon!"
        ),
        new GameSupport(
            "dilly-fortress",
            "Dilly Fortress",
            "🏰",
            "coming_soon",
            "Tower upgrades & wave records — Coming Soon!"
        ),
        new GameSupport(
            "last-zone",
            "Last Zone",
            "🪂",
            "coming_soon",
            "Battle Royale wins & cosmetics — Coming Soon!"
        )
    );

    public List<GameSupport> allGames() {
        return GAMES;
    }

    public List<String> activeGameIds() {
        return GAMES.stream().filter(g -> "active".equals(g.status())).map(GameSupport::id).toList();
    }

    public List<GameSupport> comingSoonGames() {
        return GAMES.stream().filter(g -> !"active".equals(g.status())).toList();
    }

    public boolean isActiveGame(String gameId) {
        return GAMES.stream().anyMatch(g -> g.id().equals(gameId) && "active".equals(g.status()));
    }

    public boolean isComingSoonGame(String gameId) {
        return GAMES.stream().anyMatch(g -> g.id().equals(gameId) && !"active".equals(g.status()));
    }
}
