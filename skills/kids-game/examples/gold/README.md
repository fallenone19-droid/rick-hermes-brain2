# Gold example: kids-game
**Best so far (B): PR 597**, the strongest of the first audit: all four games, specific compliance, monetization and ads-policy docs; two mutations (ads on; a tracking URL) each failed a test. What keeps it from A: no game-logic or parent-gate tests, an ads check bypassable by `ADS_ENABLED=!0`, and a weak network block.
