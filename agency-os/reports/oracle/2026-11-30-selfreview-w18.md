# oracle fallback: written adversarial self-review -- 2026-11-30 (card W18 轉場長度)

- target: W18 working tree (transition length 0.5/1/1.5/2 s; EpisodeSpine.setBookends transitionSeconds + joinProblem)
- oracle round 1: Codex `2026-11-30-review-baf9a9d6.md` -- 1 finding CONFIRMED (a transition not shorter than a 片頭／片尾
  was saved and then refused by video-service `pipeline.py` `_join_bookends` "轉場比片頭、片尾或主片還長") -> fixed.
- oracle round 2: codex BLOCKED (usage limit until 2026-11-30 18:21, `scripts/oracle-quota.ps1 -Action set`); not run.
- ORACLE_WAIVED: codex quota circuit breaker open after round 1; round 2 replaced by the self-review below + mutation.

## Claims checked
1. One invariant, one owner: `EpisodeSpine.joinProblem` (shared/episode-spine.js) = the transition must be shorter than
   each bookend; `setBookends` refuses (returns false, nothing written) for every writer -- step ⑤, 快速輸出, 編輯片頭
   (shared/bookends.js), the editor's 片頭 pane, runtime script handoff -- and both dialogs list it before sending
   (`bookendProblems`).
2. Old data: an episode with no join keeps 0.5 (`episodeTransition`), a new setting starts at 1
   (`bookendTransitionSeconds`); `normalizeBookend` still reads an absent length as 0.5. Old episodes whose bookend is
   1 s with 0.5 transition stay valid (0.5 < 1).
3. Range: page offers only TRANSITION_SECONDS; setBookends refuses outside 0.2-2 (same as backend/quick-render.cjs:80
   and video-service `_validate_bookends`). The main video shorter than the transition is not reachable: xfade between
   shots is capped at half the shortest shot (`_xfade_scenes`), and a main video < 2 s needs one shot under 2 s of voice.
4. 無 never blocks (joinProblem returns null), and the length row is hidden for 無.

## Mutation
- `if (joinProblem(...)) return false;` removed from setBookends -> `node tests/w18-transition-seconds.cjs` AssertionError
  (section 4); restored -> `w18-transition-seconds ok`.

## Residual
- 編輯片頭 dialog: says the joinProblem sentence before writing (shared/bookends.js onsubmit). An old episode without join
  whose bookend carries its own transition is judged by `episodeTransition` (that bookend's), same as the render.
