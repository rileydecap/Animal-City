---
name: game-feel-juice
description: Make actions feel great - anticipation and follow-through, hit-stop, camera kick and FOV punch, particles and sound on every verb, count-up rewards, easing, and comedy reactions - with a checklist to audit any verb in the game.
---
# Game feel ("juice")

Every verb the player does many times (flap, dig, pick up, sell, land, buy) gets the full treatment. A verb without feedback feels broken even when it works.

## The per-verb checklist
For each core verb, confirm all of these:
1. **Anticipation**: a tiny wind-up (crouch 60 ms before a jump, wings lift before a downstroke).
2. **Visual response on the character**: squash/stretch within realism (a 3–5% scale pulse), lean, pose.
3. **World response**: particles (dust, splash, dirt, feathers), ripples, props wobble.
4. **Camera**: small kick, FOV punch (+3° for 0.2 s), or a close-up for big moments. Respect reduce-motion.
5. **Sound**: a varied sample (randomise pitch ±8%, pick from 3–4 variants), timed to the animation event.
6. **UI**: number pops (+42), count-up of totals, progress bar fill with ease-out.
7. **Character reaction**: passengers/NPCs say a line ("Wheee!", "My spine!"), with cooldowns so lines don't repeat.
8. **Follow-through**: settle animation, lingering particles, a beat of silence before the next prompt.

## Techniques
- **Easing**: ease-out for things arriving (UI, camera), ease-in-out for loops; `1 - exp(-k*dt)` damping for followers.
- **Hit-stop** (40–80 ms of slowed time) on impacts and big rewards; keep audio running.
- **Count-up**: display value chases the real value: `shown += (target - shown) * (1 - exp(-dt*6))`, round, chime on finish.
- **Landing quality** grades (soft/ok/hard) give skill expression: reward soft landings with a tip.
- **Near-miss** feedback: skimming the water, passing close to a wall → whoosh + bonus.
- **Comedy**: physical comedy beats (a bump makes the passenger complain, a dropped fish bounces). Humour is game feel too.

## Rhythm
Big moments need contrast: quiet → build → burst → quiet. Don't put a banner, a toast and a pay popup on screen at once; queue them 0.6 s apart.

## Audit ritual
Record a screenshot strip and a list of events with timestamps for each verb (play test), then score each checklist line 0/1. Anything with < 6/8 gets a fix ticket.
