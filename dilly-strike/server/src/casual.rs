/* ==========================================================================
   Casual matchmaking (pure functions, unit tested; the socket side is main.rs).
   - A queued group is a party (lobby code) or one solo player. Parties always
     stay together on one team.
   - Groups are packed oldest first into two teams of at most TEAM_SIZE humans.
   - A match starts as soon as both teams are full, or when the oldest group has
     waited `fill_after_ms`; empty slots are then filled with bots.
   - Players who queue while a match on their map is running take bot slots.
   ========================================================================== */

/// Humans (plus bots) per team.
pub const TEAM_SIZE: usize = 5;
/// Default wait before bots fill a match (STRIKE_BOT_FILL_SECS overrides).
pub const DEFAULT_FILL_SECS: u64 = 15;

const BOT_NAMES: [&str; 10] = [
    "BOT-Ember", "BOT-Adder", "BOT-Scythe", "BOT-Kodiak", "BOT-Wisp",
    "BOT-Brine", "BOT-Relay", "BOT-Vanta", "BOT-Sprig", "BOT-Gherkin",
];

#[derive(Debug, Clone, PartialEq)]
pub struct Group {
    pub key: String,
    pub size: usize,
    pub since_ms: u64,
}

/// Seconds before bots fill a match, from STRIKE_BOT_FILL_SECS (1..=300) or the default.
pub fn fill_after_ms() -> u64 {
    std::env::var("STRIKE_BOT_FILL_SECS")
        .ok()
        .and_then(|v| v.trim().parse::<u64>().ok())
        .filter(|s| (1..=300).contains(s))
        .unwrap_or(DEFAULT_FILL_SECS)
        * 1000
}

/// Decide whether queued groups (one map) form a match now. Returns the group keys for
/// (alpha, omega). Groups larger than a team are ignored; groups that do not fit wait.
pub fn plan_match(groups: &[Group], team: usize, now_ms: u64, fill_after_ms: u64) -> Option<(Vec<String>, Vec<String>)> {
    let mut sorted: Vec<&Group> = groups.iter().filter(|g| g.size > 0 && g.size <= team).collect();
    sorted.sort_by_key(|g| g.since_ms);
    let oldest = sorted.first()?;
    let waited = now_ms.saturating_sub(oldest.since_ms);

    let (mut alpha, mut omega) = (Vec::new(), Vec::new());
    let (mut na, mut no) = (0usize, 0usize);
    for g in &sorted {
        // fewer humans first (ties -> alpha); else the other team if it fits
        let alpha_first = na <= no;
        let order = if alpha_first { [true, false] } else { [false, true] };
        for to_alpha in order {
            let n = if to_alpha { na } else { no };
            if n + g.size <= team {
                if to_alpha {
                    alpha.push(g.key.clone());
                    na += g.size;
                } else {
                    omega.push(g.key.clone());
                    no += g.size;
                }
                break;
            }
        }
    }
    let full = na == team && no == team;
    if full || waited >= fill_after_ms {
        Some((alpha, omega))
    } else {
        None
    }
}

/// Team for a group joining a running match: one with room for `size` humans and at least
/// `size` bots to replace (fewer humans preferred, ties -> alpha). `None` if neither fits.
pub fn join_team(humans: [usize; 2], bots: [usize; 2], size: usize, team: usize) -> Option<usize> {
    let fits = |t: usize| humans[t] + size <= team && bots[t] >= size;
    let order = if humans[0] <= humans[1] { [0, 1] } else { [1, 0] };
    order.into_iter().find(|&t| fits(t))
}

/// A bot name not already used in the match.
pub fn bot_name(taken: &[String]) -> String {
    for n in BOT_NAMES {
        if !taken.iter().any(|t| t == n) {
            return n.to_string();
        }
    }
    let mut i = 2;
    loop {
        let n = format!("BOT-{}", i);
        if !taken.contains(&n) {
            return n;
        }
        i += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn g(key: &str, size: usize, since: u64) -> Group {
        Group { key: key.into(), size, since_ms: since }
    }

    #[test]
    fn waits_until_full_or_fill_time() {
        let q = [g("A", 2, 0)];
        assert_eq!(plan_match(&q, 5, 5_000, 15_000), None);
        assert_eq!(plan_match(&q, 5, 15_000, 15_000), Some((vec!["A".into()], vec![])));
    }

    #[test]
    fn full_teams_start_at_once_and_parties_stay_together() {
        let q = [g("P1", 3, 0), g("P2", 4, 1), g("s1", 1, 2), g("s2", 1, 3), g("P3", 2, 4)];
        // 9 of 10 slots placeable: not full, so it waits for the fill time
        assert_eq!(plan_match(&q, 5, 10, 15_000), None);
        let (a, o) = plan_match(&q, 5, 15_000, 15_000).unwrap();
        // P1 -> alpha(3), P2 -> omega(4), s1 -> alpha(4), s2 -> alpha(5), P3 (2) fits nowhere and waits
        assert_eq!(a, vec!["P1".to_string(), "s1".to_string(), "s2".to_string()]);
        assert_eq!(o, vec!["P2".to_string()]);
    }

    #[test]
    fn exactly_full_starts_without_waiting() {
        let q = [g("A", 5, 0), g("B", 5, 1)];
        assert_eq!(plan_match(&q, 5, 2, 15_000), Some((vec!["A".into()], vec!["B".into()])));
    }

    #[test]
    fn oversize_and_empty_groups_are_ignored() {
        assert_eq!(plan_match(&[g("X", 6, 0), g("Y", 0, 0)], 5, 99_999, 15_000), None);
    }

    #[test]
    fn joining_takes_bot_slots() {
        assert_eq!(join_team([2, 1], [3, 4], 2, 5), Some(1));
        assert_eq!(join_team([1, 1], [4, 4], 3, 5), Some(0));
        assert_eq!(join_team([5, 4], [0, 1], 2, 5), None);
        assert_eq!(join_team([3, 5], [2, 0], 2, 5), Some(0));
    }

    #[test]
    fn bot_names_are_unique() {
        let taken: Vec<String> = BOT_NAMES.iter().map(|s| s.to_string()).collect();
        assert_eq!(bot_name(&[]), "BOT-Ember");
        assert_eq!(bot_name(&taken), "BOT-2");
    }
}
