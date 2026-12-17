# My AI found a bug I had just written. Twice.

*Notes from [Pelatih AI: Liga Jajanan](../../README.en.md), a 3D futsal game whose teams learn to play through reinforcement learning. Indonesian version: [Otak AI saya menemukan bug yang baru saja saya buat](ai-menemukan-bug-kiper.md).*

## The problem: players that moved like robots

The match engine in this project is deliberately simple. Each player is a point on a 2D plane, and all movement is governed by one number: a maximum acceleration of 14 m/s² in any direction. That simplicity is what lets 16,384 matches run at once on a laptop GPU to train the RL brain.

On screen, though, the players looked wrong. I measured it with a small script:

- Every player turned more than 120° without slowing down about **10 times per minute**. People can't do that; they have to brake first.
- Players **sprinted 28% of the time** and almost never stood still (0.8%).

The fix sounded simple: use human-like limits. 7 m/s² to speed up, 10 m/s² to brake, 8 m/s² of grip when turning. On top of that, a player who has reached his spot **stands and waits**, and only moves again once the spot has shifted more than 1.6 m.

The numbers improved right away: turns without braking dropped to 0.5 per minute and sprinting to 11%. Match statistics still looked reasonable. Goals rose from 1.28 to 1.88 per team per match, which is actually closer to real futsal.

I thought I was done.

## Bug one: the keeper who also stood and waited

Because the movement rules changed, the RL brain had to be retrained. After 45 minutes on the GPU its report card looked good, almost too good: 100% wins, an average score of 15 − 0.3. One number was odd, though: **0.5 passes per match**. The old brain made 14.

The project has a script, `inspect_goals.py`, that dissects every goal: from how far, into which corner, and where the opposing keeper was. It showed:

```
last kick type:     96% shots into the y+ corner
shot distance:      6.5 / 7.0 / 11.1 m   (10th / 50th / 90th percentile)
opposing keeper |y|: 0.0 / 0.0 / 0.7 m
```

The opposing keeper was **always dead center**. The RL brain didn't need to pass. It just carried the ball to about 7 meters and shot into the same corner.

The cause was my own new rule. "Stand and wait until your spot moves more than 1.6 m" applied to keepers too, and a keeper's ideal spot (on the line between the ball and the center of the goal, 1.3 m out) almost never moves that far. So the keeper never moved.

The fix was one line: keepers don't follow the stand-and-wait rule.

## Bug two: stopping 0.4 meters too early

Another 45 minutes of retraining. The report improved, but dissecting the goals showed the same pattern: **98% of shots into one corner**, with the keeper at |y| ≈ 0.1.

There was a second bug in the braking formula I had written to make players stop on time:

```ts
const speed = Math.sqrt(2 * PLAYER_DECEL * 0.8 * Math.max(0, d - STOP_RADIUS * 0.5));
```

When the distance `d` to the target is under 0.4 m, the requested speed is zero. For outfield players that's fine. But when an opponent shoots from a moderate angle, the keeper should shift by about 0.4 m, exactly the size of that dead zone. So the keeper stayed put.

Once keepers went back to a precise approach (slow down gradually and stop exactly on the spot), everything returned to normal:

| | Original | Keeper bug | Fixed |
|---|---|---|---|
| Goals per team per match (scripted vs scripted) | 1.28 | 1.88 | 1.13 |
| Edge of the strongest tactic | +0.22 | +0.75 | +0.23 |
| Passes per match, 45-minute RL brain | 14 | 0.5 | 20 |
| RL shots into the same corner | 57% | 96% | 55% |

The final RL brain shoots into both corners, often passes before scoring, and passes more than the old version.

## A test that has never failed can't be trusted yet

Both bugs got past every existing test, so I wrote `test-motion.ts` to guard against them. Writing that test taught me the most.

**First attempt**: measure how much the keeper moves while the ball is in his half. It passed on the correct code. Then I put the bug back to make sure the test would fail, and **it still passed**. The buggy keeper did move a lot, just in big jumps.

**Second attempt**: measure how far the keeper shifts toward the ball's side when the ball is out wide. It passed on the buggy code again. When the ball is far enough to the side, the keeper's ideal spot eventually moves more than 1.6 m, so even the buggy keeper moves.

**Third attempt**: measure the thing the RL brain actually exploited, which is **how far the keeper is from his own ideal spot** while an opponent has the ball within shooting range.

```
correct code:     average 0.30 m
with keeper bug:  average 0.58 m
```

Finally, a clear difference. I set the threshold at 0.42 m and checked both ways: the test passes on the correct code and fails on both buggy versions.

## Lessons

1. **Aggregate statistics can mislead.** Goals rose 47%, which looked like a natural side effect of new movement rules, not a bug. What exposed it was looking at *how* goals happened, not *how many*.
2. **An RL agent is a very diligent tester.** It doesn't care what the code was meant to do, only where the gaps are. Within minutes it found a bug that had slipped past every test and past me. Dissecting its behavior gets you that information for free.
3. **A new test only means something once it has been shown to fail.** Two of my first three versions passed on broken code. Without deliberately putting the bug back, I wouldn't have known.
4. **Measure what is actually being exploited.** "The keeper moves" and "the keeper is in the right place when the opponent shoots" sound similar, but only the second one matters.

The full code is in [this repository](../../README.en.md): the movement rules in `src/sim/match.ts` and `rl/futsal.py`, the goal dissector in `rl/inspect_goals.py`, and the test in `scripts/test-motion.ts`.
