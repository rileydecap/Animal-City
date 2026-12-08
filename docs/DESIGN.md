
# Animal City: Full Game Design Document

> Copied from the Claude Doc https://claude.ai/artifact/BJj24Y2ySmpc3tWYByxxWg on 2026-12-08. That doc is the source of truth; this copy is for agents working in the repo.

2026-12-08 · Riley · Working title. Pelican Air is the first animal.


## The pitch

Animal City is a story-mode 3D game where you live one animal's life in a real-feeling human city and slowly help the animals take it over. You start by picking whose journey to play: a pelican who runs an air-taxi service, a mole who digs and scavenges under the streets, or a dog who lives with a human family and quietly lifts their valuables. Each animal earns money its own way, and all of them sell, buy and trade at one shared animal market hidden in the city.

**The hook in one line:** the city looks completely real, but underneath it the animals have their own economy, and you are building an empire inside it.

- **Genre:** story-driven life sim and light adventure, third person, single player.
- **Feel:** cozy and funny on the surface, with a little heist tension. Think of a nature documentary that turned into a caper.
- **Who it's for:** anyone 10 and up. A first-time player should understand what to do within 60 seconds.
- **Platform target:** Windows PC first (keyboard and mouse or a controller), consoles later.
- **Session length:** a satisfying loop in 10 minutes, a chapter in about 1 to 2 hours.
- **Working title:** Animal City. Pelican Air stays the name of the pelican's business inside the game.

**What makes it different**

- Every animal is a different kind of game: flying and delivery (pelican), digging and survival (mole), stealth inside a home (dog).
- One economy connects them. Things a mole digs up can end up in the pelican's village. Jewelry a dog steals funds the mole's crew.
- You grow from a nobody into a boss. Early on you do every job yourself. Later you hire, delegate and run the business.
- Graphics target is photoreal: real feathers, real fur, real rain on real streets.


## Design pillars

Every design decision gets checked against these five rules. If a feature breaks one, it gets cut or simplified.

1. **Near-perfect graphics.** The world should look like real footage. Animals have individually rendered feathers and fur, wet surfaces reflect, light changes through the day. If a screenshot looks "game-y", it isn't done.
2. **Easy to play, easy to understand.** One button does the main action. The game always shows the next goal on screen. No menus deeper than two levels. No reading a manual.
3. **Every animal is its own game.** The pelican, mole and dog share the city and the market, but they play differently. Each needs its own core skill and its own way to make money.
4. **From worker to boss.** Each journey starts small and lonely. You earn trust and money, then you hire helpers, expand your base and run things from the top.
5. **One living city.** All journeys happen in the same city at the same time. What one animal does can show up in another animal's story.

**What we will NOT do**

- No combat-heavy gameplay. Danger comes from being caught, getting hungry, or losing trust, not from fights.
- No grinding walls. If a player is stuck earning money for more than 15 minutes, the economy is broken.
- No gore and no animal cruelty. Getting caught means being chased off or locked out, never hurt.
- No copying art, characters or designs from existing games. Everything is original.


## Starting the game: pick, name, save

The first five minutes decide whether a player stays, so the start is short, beautiful and clear.

**Opening shot (about 40 seconds, skippable)**

- Dawn over the city, shot like a nature film. The camera drifts from the harbor (a pelican lands on a piling), down a storm drain (a mole's nose pokes out of the dirt), to a suburban kitchen window (a dog eyes a watch on the counter).
- A narrator says one line: "The humans think they run this city."

**Choose your journey screen**

- Three animals stand in a row in a real-looking setting, idling and reacting to the mouse.
- Hover one to see a 10-second preview of its gameplay and three lines of text: what it does, how it earns, how hard it is.
- Locked animals (future ones) show as silhouettes with "Coming later".

| Animal | You play as | How you earn | Difficulty |
|---|---|---|---|
| Pelican | Harbor pelican starting an air-taxi | Flying animals and cargo around the city | Easy, recommended first |
| Mole | Young mole under the old town | Digging up and stealing things to sell | Medium |
| Dog | Family dog in the suburbs | Sneaking jewelry and watches out of the house | Medium |

**Name your animal**

- One text box, a dice button for a random funny name, and a Confirm button.
- Light customization only: 3 to 5 natural color variants and one accessory (bandana, collar, leg band). Realism first, so no wild colors.

**Progress saves per animal**

- Each animal has its own save slot with its name, a portrait, chapter, money and playtime.
- Up to 3 Cities, so a player can run a second pelican in a fresh City if they want.
- Autosave on every delivery, sale, upgrade and chapter step. Manual save from the pause menu.
- The title screen shows a "Continue" button that jumps straight into the last animal played.
- Money is per animal, but the shared City remembers big events (for example, once any animal pays to upgrade the market, it's upgraded for all three). See Save system for details.


## The world: Harbor City

Harbor City is a fictional coastal city of about 1 square mile of playable space at launch, built in layers: the sky and rooftops, the streets and homes, and the tunnels underneath. Each animal mainly lives in one layer but can visit the others.

**Districts**

| District | Look and feel | Main animal | What's there |
|---|---|---|---|
| The Harbor | Wooden piers, fishing boats, gulls, fog in the morning | Pelican | Pelican village on an old pier, fish market, ferry terminal |
| Old Town | Brick streets, cafes, a clock tower, street markets | Mole | Farmers' market, antique shop, the pawn shop |
| The Sewers and Tunnels | Brick tunnels, old subway lines, roots, water | Mole | Dig sites, lost-item piles, the hidden Animal Market entrance |
| Maple Hills (suburbs) | Lawns, family houses, a park, a school | Dog | The dog's family house, neighbors' houses, dog park |
| Downtown | Glass towers, rooftops, traffic | All (later chapters) | Rooftop gardens, a bank, the final story locations |
| Gull Island | Small rocky island off the coast | Pelican | Storage, rival birds, a late-game secret |

**The Pelican Village**

- Starts as one rotten pier with a few nests and an old pelican elder.
- Grows as you invest: new nests, a launch deck, a fish smokehouse, a sign that reads Pelican Air, a lighthouse lookout, and eventually a full hub that other pelicans move into.
- Visually changes every time you upgrade it, so you can see your progress from the air.

**The Animal Market**

- A hidden bazaar inside an abandoned subway station under Old Town.
- Stalls run by different animals (raccoons, rats, crows, a tortoise banker). Lit by string lights and phone screens found by animals.
- It is the heart of the economy and the place where all three journeys cross.

**Time and weather**

- Full day and night cycle: one game day is about 24 real minutes.
- Weather: clear, fog, rain, storm, heat wave. Weather changes gameplay (fog makes flying harder, rain softens dirt for the mole, storms keep the family home).
- Seasons can come later. Launch with late summer.


## The shared economy

All three animals feed one economy with three places to make deals: the Animal Market (sell to animals), the Pawn Shop back counter (sell human valuables), and trading (swap items with animals, mostly for building materials). The currency is **Coins**: real human coins and bills that animals collect, shown as one number on screen.

**1. The Animal Market (sell and buy with animals)**

- Each stall has an animal owner who wants certain things. The crow wants shiny objects. The raccoon wants food. The rat tailor wants fabric. The tortoise banker holds your savings and gives loans.
- Each stall shows a "Wants today" board with 3 items and a price bonus. This is the main reason to visit every day.
- Prices move with supply and demand. Sell 10 bottle caps in a row and the price drops. Bring something rare and the price spikes.
- Your reputation at the market unlocks better stalls, rarer items and bigger orders.

**2. The Pawn Shop back counter (human goods)**

- A real human pawn shop in Old Town. The human owner works the front.
- In the back room, an old tabby cat named Biscuit runs a side counter. She buys human valuables from animals (rings, watches, phones, earbuds, coins collections) and quietly slips them into the owner's stock. The owner thinks he's a genius buyer.
- Biscuit pays the best prices for human goods but asks no questions only if your reputation with her is high. At low reputation, she lowballs you.
- She also gives jobs: "Find me a gold pocket watch by Friday". These are high-paying special orders.

**3. Trading with animals (barter)**

- Any friendly animal in the world can trade. Press the talk button, see what they have and what they want, swap.
- Trading is the main way to get building materials, which you can't buy with Coins early on.
- Example: give a beaver 3 fish for 5 planks. Give a pigeon a shiny button for a length of rope.

**Building with materials**

- Every animal has a home base to build and upgrade: the pelican's pier village, the mole's burrow network, the dog's hidden stash under the porch.
- Building is simple: choose a spot, pick a piece from a short menu, and see what materials it needs. Missing materials show where to get them.

| Material | Where it comes from | Used for |
|---|---|---|
| Twigs and reeds | Parks, riverbanks, trading with birds | Nests, early huts |
| Planks | Beavers, construction sites | Piers, decks, shelves |
| Rope and netting | Docks, fishing boats, pigeons | Launch decks, cargo nets |
| Bricks and stone | Mole digging, old walls | Tunnels, ovens, storage |
| Sheet metal and wire | Junkyard, rats | Roofs, lights, gadgets |
| Glass and lights | Downtown trash, crows | Lighting, lookout, signs |

**Economy rules of thumb (for balancing)**

- A new player should earn their first 100 Coins in under 10 minutes.
- The first upgrade costs about 150 Coins so it arrives within the first 15 minutes.
- Each chapter should take roughly 10x more money than the last, but income should also grow about 10x through hires and upgrades.
- Items are tagged by rarity: Common, Uncommon, Rare, Treasure. Treasure items always trigger a short celebration moment.


## Journey 1: The Pelican (Pelican Air)

You are a young brown pelican who starts an air-taxi service for animals that can't fly. You begin by begging for rides around the harbor, build trust one safe trip at a time, and end up running Pelican Air, the city's most trusted animal airline, with a crew of pelicans and a full village.

**Core loop (the 2-minute cycle)**

1. Find a passenger. Early on, fly up to animals and ask "Need a ride?". Later, they come to your perch.
2. Pick them up. Land near them; they hop into your throat pouch or onto your back depending on size.
3. Fly them there. Follow a soft glowing trail if you want, or find your own route.
4. Deliver and get paid. Coins plus a tip based on speed, smoothness and safety.
5. Spend. Upgrade yourself, your village or your service.

**How flying works (easy, but feels real)**

- Hold one button to flap and climb, release to glide. Steer with the stick or mouse. That's it.
- Real pelican physics in the background: heavy takeoff run, effortless gliding, ground effect skimming just above water, thermals over warm roofs that lift you for free.
- Stamina bar: flapping drains it, gliding and thermals refill it. Eating fish refills it fully.
- Passengers react to how you fly: a scared hedgehog squeaks during steep dives, a thrill-seeking squirrel cheers during loops.

**Trust and reputation (the heart of this journey)**

| Trust level | What players see | What changes |
|---|---|---|
| 1. Stranger | Animals ignore you or say no | You must ask animals for rides; low pay, mostly 5 to 15 Coins |
| 2. Known | Some animals say yes, a few wave you down | First repeat customers; small tips |
| 3. Trusted | Regulars call you by name | Regulars come to your perch; you can raise prices 25% |
| 4. Favorite | A booking board appears at the village | Scheduled routes, VIP passengers, cargo contracts, prices up 75% |
| 5. Legend | Your name is known citywide | Hire other pelicans, open new routes, story missions unlock |

- Trust rises with on-time, gentle, safe trips. It drops if you drop a passenger (they land safely in water or a bush, but they're angry), arrive very late, or crash.
- Regulars have names, personalities and favorite routes. Example: Mrs. Pennywhistle, an elderly hedgehog who visits her grandkids every Tuesday and tips in cookies.

**Job types (unlock over time)**

- Short hops across the harbor.
- Commuter runs: Old Town to Maple Hills on a schedule.
- Cargo: carry items for the market, the mole or the dog (crossover with other journeys).
- Rush jobs: double pay, timer.
- VIP flights: famous animals, extra-smooth flying required.
- Night flights: harder, better pay.
- Story flights: carry key characters in the city takeover plot.

**Running the business**

- At Legend trust, hire pelicans from the village. Each has stats (speed, care, stamina) and a wage.
- Assign hires to routes. They earn passive income while you fly special jobs.
- Price-setting screen: a simple slider per route. Too high and riders go elsewhere; just right and the board stays full.

**Pelican upgrades (examples)**

- Body: stronger wings (faster climb), bigger pouch (bigger passengers), better lungs (more stamina).
- Gear: a leather saddle for back-riders, a harness for cargo, a little headlamp for night flights.
- Village: launch deck, smokehouse (free stamina food), lookout tower (shows ride requests on the map), booking board, crew nests.

**Bridge from the current prototype**

The existing Pelican Air web prototype is the starting point for this journey. Its flight feel is the first thing to perfect before anything else is built.


## Journey 2: The Mole

You are a small, nearly blind mole living under Old Town. You dig through soil, old pipes and forgotten tunnels, find lost treasures, steal what you can from the markets above, and sell it all at the Animal Market. You must eat to survive. Once you have money and reputation, you hire other moles to dig for you and become the boss of the underground.

**Core loop**

1. Dig. Tunnel through dirt toward signals on your Sense meter (smell, vibration, sound).
2. Find. Dig up lost items: coins, rings, keys, old toys, bottle caps, and sometimes real treasure.
3. Eat. Grab worms and grubs while digging to keep your Hunger bar up.
4. Sneak up. Pop out of the ground at the farmers' market or into a shop's cellar to grab food and goods.
5. Sell. Carry your haul to the Animal Market or Biscuit's pawn counter.
6. Expand. Spend on claws, burrow rooms and, later, a crew.

**Digging (simple, satisfying)**

- Point the direction and hold the dig button. The mole tunnels forward, leaving a real tunnel you can travel later.
- Soil types change speed: soft loam (fast), clay (slow), roots (need sharp claws), stone and concrete (need upgrades).
- The ground has believable cross-sections: topsoil, roots, pipes, old foundations, sewer bricks. Digging into a sewer line opens a whole new area to explore.
- Because moles see poorly, the screen uses a Sense view: a warm glow shows smells and vibrations through the dirt. This makes finding things easy and looks beautiful.

**Survival (Minecraft-style, but gentle)**

| Bar | Goes down when | Fill it by | If it empties |
|---|---|---|---|
| Hunger | Over time, faster when digging hard | Worms, grubs, stolen market food, food from your pantry | You slow down, then faint and wake up in your burrow, dropping half your carried items |
| Stamina | Digging through hard ground | Resting, eating | You can't dig until you rest |
| Air (deep tunnels only) | Deep or flooded tunnels | Returning to an open tunnel | Same as Hunger fainting |

- Real moles need to eat a lot, so food is a constant small goal, not a punishment.
- You can build a Pantry room and store worms, like real moles do.

**Stealing above ground**

- At the farmers' market and shop cellars, pop up from below and grab food or small items.
- Humans notice movement. A simple Noticed meter fills when you're in someone's view. If it fills, they chase you with a broom and you dive back underground.
- Things to steal: vegetables, cheese, lost wallets dropped under stalls, coins in a tip jar, jewelry from a cellar safe in later chapters.
- Bigger heists (a jeweler's basement, a bank vault in the final chapter) are special story missions.

**Underground Boss (late journey)**

- With enough reputation, recruit moles at the Animal Market. Each has a trait: Fast Digger, Treasure Nose, Strong Back, Night Owl.
- Send crews to dig zones on a map. They return hauls over time. You pay wages in Coins and food.
- Build a burrow headquarters: barracks, pantry, workshop, treasure vault, map room.
- You switch from doing every dig yourself to planning, choosing big targets and leading heists.

**Mole upgrades (examples)**

- Claws: steel-tipped (clay), diamond-edge (stone), drill claws (concrete).
- Nose: find rarer items from farther away.
- Belly: bigger hunger bar.
- Backpack: carry more items per trip.
- Burrow: rooms, rail carts for moving loot, glowing mushroom lights.


## Journey 3: The Dog

You are a scruffy rescue dog adopted by the Alvarez family in Maple Hills. By day you're the perfect pet. When nobody's looking, you sneak jewelry, watches and small valuables out of the house and the neighbors' houses and sell them through the Animal Market and Biscuit's pawn counter. The challenge is balancing two lives: keep the family loving you, and keep the stash growing.

**Core loop**

1. Be a good dog. Do family moments (fetch, greet them at the door, sit for dinner) to keep Family Love up.
2. Scout. Watch where humans put things: the watch on the nightstand, earrings by the sink.
3. Grab. When the room is empty, pick it up in your mouth.
4. Stash. Hide it under the porch, in the garden, or in your bed.
5. Smuggle. On walks or through the backyard fence gap, carry items to the market contacts.
6. Sell and upgrade.

**Two meters to balance**

| Meter | Goes up when | Goes down when | Why it matters |
|---|---|---|---|
| Family Love | Playing, cuddling, being on time for walks, guarding the house | Being caught, messes, missing family moments | High Love means more freedom: doors left open, longer walks, a doggy door |
| Suspicion | Items go missing, you're seen near the scene | Time passes, a lost item "turns up" (you return it) | High Suspicion means locked rooms, a pet camera, a trip to the vet to check your stomach |

- Returning a stolen item on purpose ("Look, the dog found Mom's ring!") lowers Suspicion and raises Love. A smart player uses this as a strategy.
- Nobody ever gets hurt and the dog is never punished harshly. Worst case: grounded in the laundry room for the night.

**Stealth (light, readable)**

- Humans have a simple vision cone shown on the floor only when you're sneaking.
- Sneak button makes you crouch and walk on soft paws. Hardwood floors creak, carpets are silent.
- The family has routines: Dad leaves at 8, the teenager naps after school, Grandma watches TV at 7. Learning routines is the puzzle.
- The cat next door is a rival who can rat you out unless you bribe her with treats.

**Expanding the operation**

- Unlock neighbors' houses through the dog park social network: other dogs let you in on their homes for a cut.
- Recruit a crew: a nervous chihuahua lookout, a big lab who carries heavy items, a smart poodle who knows where the safes are.
- Late game: you run a ring of house dogs across Maple Hills while you plan bigger jobs (the jewelry store downtown).

**Dog upgrades (examples)**

- Nose: sniff out hidden valuables (reveals items through drawers).
- Paws: quieter steps, faster sprint.
- Charm: puppy eyes instantly lower Suspicion once per day.
- Collar gadget: a tiny pouch to carry two items.
- Stash: bigger and better hidden stash, eventually a secret tunnel linked to the mole's network (crossover).


## Upgrades and progression

Every animal grows along the same four tracks, so players learn the system once and it works for every journey. Each track has 5 tiers, and every tier must change something you can see or feel.

| Track | What it improves | Pelican example | Mole example | Dog example |
|---|---|---|---|---|
| Body | The animal itself | Wings, pouch size, stamina | Claws, belly, nose | Paws, nose, charm |
| Gear | Tools and items worn | Saddle, cargo harness, headlamp | Backpack, helmet light, drill claws | Collar pouch, quiet booties |
| Home | Your base | Pier village buildings | Burrow rooms and rails | Hidden stash, secret tunnel |
| Crew | Helpers who earn for you | Hired pelican pilots | Digger moles | Lookout and carrier dogs |

**How players progress**

- **Coins** buy most Body and Gear upgrades.
- **Materials** (from trading and finding) build Home upgrades.
- **Reputation** unlocks the next tier of everything. You can't buy your way to tier 4 without earning trust.
- **Story chapters** unlock new districts, new jobs and the Crew track.

**Upgrade screen rules**

- One screen per animal, four columns (the four tracks), five rows (the tiers).
- Each upgrade shows the item in 3D, its cost, and a one-line "what it does".
- Buying an upgrade plays a short animation of the animal using it right away.
- A small green dot appears on the upgrade button whenever you can afford something new.

**Crew system (shared rules)**

- Hire from the Animal Market notice board once you reach trust level 4 in that journey.
- Each hire has 3 stats (1 to 5 stars) and a trait. They want wages and food daily.
- Assign them to a job zone on a simple map. They return earnings and sometimes stories or problems ("Gus got stuck in a pipe, go help!"), which become mini-missions.
- Happy crews work better. Pay late and they slow down or quit.
- Max crew size grows with Home upgrades: 3, then 6, then 12.


## Story mode: the animals take the city

Each animal has a 5-chapter story. All three stories happen in the same city and lead to a shared finale where the animals, working together, quietly take control of Harbor City.

**The big story**

- A human company, Greyline Developments, plans to tear down the harbor piers, Old Town's markets and the old tunnels to build a giant mall and parking garage.
- That would wipe out the pelican village, the mole burrows and the Animal Market.
- Each animal starts out just trying to survive and earn. Over the chapters, they discover Greyline's plan, gain power, and finally team up to stop it and take over the city's hidden economy for good.
- Tone: funny and warm, with real stakes. Animals never talk to humans. Humans never know what's going on.

**Rivals (one per journey)**

- **Pelican:** Captain Gristle, a big herring gull who runs a cheap and dangerous rival air service and bullies the harbor.
- **Mole:** The Duke, a sewer rat boss who controls the underground and taxes every dig.
- **Dog:** Duchess, the neighbor's Persian cat, who knows your secret and wants a cut.

**Chapters by animal**

| Chapter | Pelican | Mole | Dog |
|---|---|---|---|
| 1. Nobody | Ask for rides on the harbor, earn your first trust, fix up one nest | Dig your first tunnel, survive, sell your first find | Get adopted, learn the house, steal your first earring |
| 2. Making a name | First regulars, beat Gristle in a race, open the booking board | Find a lost sewer line, meet the Animal Market, pay off The Duke | Find the fence gap, meet Biscuit, handle Duchess |
| 3. Going pro | Commuter routes and cargo, the village grows, first story flight | First crew moles, burrow HQ, steal from the farmers' market | Unlock neighbor houses, first dog crew, a close call with the family |
| 4. The boss | Hire pelican pilots, Gristle's gulls sabotage you, win them over or drive them off | Take over The Duke's tunnels, discover Greyline's survey stakes | Big job at a party, find Greyline papers in the dad's briefcase |
| 5. The takeover | Airlift the crew for the finale | Dig the route under Greyline's office | Steal the plans and the deed key |
| Finale (shared) | All three animals pull off one big heist together: the plans vanish, the deed ends up in the harbor, Greyline gives up, and the animals now quietly run the city |  |  |

**How the shared finale works**

- The finale unlocks in a save when all three animals finish chapter 5 in the same City save.
- Players switch between the three animals during the heist (pelican in the sky, mole underground, dog inside the office).
- If a player only likes one animal, each journey also has its own satisfying chapter 5 ending.

**Crossovers during the story**

- The pelican can be hired by the mole and dog to fly loot or crew.
- The mole's tunnels open shortcuts in the dog's neighborhood.
- The dog's stolen papers reveal story clues for the other two.

**After the story**

- Free play continues: keep growing the business, max upgrades, complete all regulars' stories, collect every Treasure item.
- New animals can be added later as new journeys (ideas: a raccoon running a food business, a pigeon courier network, a cat burglar, a crow information broker).


## Controls and ease of play

Every animal uses the same buttons for the same jobs. Only the main action changes. A new player should be able to play with just movement and one button.

| Action | Keyboard and mouse | Controller | Pelican | Mole | Dog |
|---|---|---|---|---|---|
| Move | WASD | Left stick | Steer in the air | Steer the dig | Walk and run |
| Camera | Mouse | Right stick | Look around | Look around | Look around |
| Main action | Space (hold) | A / Cross (hold) | Flap and climb | Dig | Jump |
| Interact | E | X / Square | Pick up passenger, talk | Grab item, eat, talk | Grab in mouth, talk |
| Special | Shift | Right trigger | Dive | Sense view | Sneak |
| Map | M | Touchpad / Back | City map | Tunnel map | House map |
| Pause and menus | Esc | Start |  |  |  |

**Making it easy**

- **Always-on goal line:** the top of the screen always says what to do next in one short sentence ("Fly Pip to the bakery").
- **Soft guidance:** a faint trail or glow points the way. Players can turn it off in settings for a more natural look.
- **Teach by doing:** no tutorial screens. The first 10 minutes of each journey introduce one control at a time inside the story.
- **Forgiving failure:** no game-over screen. You faint, fall in water or get chased off, and you're back in seconds with a small cost.
- **Assist options:** auto-flap for the pelican, auto-eat for the mole, slower humans for the dog, plus subtitles, color-blind modes, text size and one-handed control mapping.
- **Smart camera:** pulls back when flying fast, moves close and low inside houses, frames the target automatically during deliveries.


## UI and HUD

The screen stays almost empty so the graphics carry the game. UI appears only when it's needed and fades out after 3 seconds of no change.

**In-game HUD**

- **Top center:** the current goal, one line.
- **Top right:** Coins and today's earnings, small and white.
- **Bottom left:** the animal's bars as small rings (Stamina for the pelican, Hunger and Stamina for the mole, Family Love and Suspicion for the dog). They fade when full.
- **Bottom right:** a compass strip with icons for the goal, home and market. No minimap by default; the full map opens with M.
- **Prompts:** button hints appear next to objects in the world ("E  Pick up Pip"), never in a corner.

**Menus**

- Pause menu with 5 options only: Resume, Map, Upgrades, Journal, Settings.
- **Journal:** current chapter, goals, regulars or crew list, and collected Treasures.
- **Market screen:** a 3D stall with the owner animal behind it. Your items sit on the left, their offer on the right, one Sell button. A trade shows a simple "you give / you get" view.
- **Upgrade screen:** the 4 tracks by 5 tiers grid described above.

**Style**

- Clean, modern and quiet: soft white text with a light shadow, thin rounded panels with a little blur behind them, one accent color per animal (pelican: sunset orange, mole: warm amber, dog: teal).
- Big readable fonts. Every icon has a text label the first time it appears.
- Feedback feels great: coins fly into the counter with a soft chime, trust level-ups get a short slow-motion moment and a sound sting.

**Screens to design (checklist for the build)**

- Title screen with Continue, New Journey, Load, Settings
- Choose your journey
- Name and look
- In-game HUD per animal
- Pause, Map, Journal
- Market stall, pawn counter, trade
- Upgrades
- Crew management
- Settings (graphics, audio, controls, accessibility)


## Art direction and graphics target

The graphics goal is as close to photoreal as a web game can get: it should look like a nature documentary filmed in a real city. This is the top priority after ease of play, and every asset is judged against real reference photos and video.

**The look**

- **Animals:** anatomically accurate, real proportions, real movement. Pelicans have layered feathers that ruffle in wind and darken when wet. The mole has velvety fur and pink, oversized digging hands. The dog has fur that moves, wet nose shine and expressive eyes.
- **Acting:** animals show emotion through real animal body language (ears, posture, tail, head tilts), never cartoon faces or talking mouths. Dialogue is shown as subtitles with small animal sounds.
- **Environments:** real materials everywhere: weathered wood, wet cobblestones, rusty metal, soft soil cross-sections, glossy kitchen tile.
- **Light:** golden hour sunrises over the harbor, hard midday shadows, sodium streetlights at night, flashlight-like warmth in tunnels.
- **Weather and atmosphere:** volumetric fog, rain streaks and puddle ripples, heat haze, dust in sunbeams, underground mist.
- **Camera:** like a wildlife cinematographer: slight lens breathing, depth of field during dialogue, motion blur at speed.

**Quality bar (must have before a scene ships)**

- Physically based materials on every surface, made from real scan references
- Real-time shadows from the sun and from lamps
- Image-based lighting from real sky HDRs, matched to time of day
- Screen-space reflections and ambient occlusion
- Feathers and fur rendered as layered shells or cards, not flat textures
- Water with waves, foam, reflections and refraction
- Cinematic post-processing: filmic tone mapping, bloom, depth of field, subtle film grain
- Side-by-side check against a real photo of the same kind of place

**Original art only**

- All characters, buildings and the city are designed for this game. No assets, characters or designs copied from other games.
- Licensed scan libraries and stock textures are fine where the license allows game use.

**Graphics settings**

- Presets: Low, Medium, High, Ultra, plus Auto that picks based on the player's hardware.
- Ultra is the showcase. High must still look great on a mid-range gaming PC at 60 frames per second.


## Audio

Sound sells realism as much as graphics. The rule: if it would make a sound in real life, it makes a sound in the game.

- **Animals:** real recorded animal sounds (pelican grunts and bill clacks, mole squeaks and digging scratches, dog huffs, whines and barks). Characters "speak" with short sound bursts plus subtitles, never human voices.
- **World:** layered city ambience per district: harbor waves, gulls, ship horns; Old Town cafe chatter and church bells; sewer drips and echoes; suburban lawnmowers and TV murmur.
- **3D positional sound:** every sound comes from its source. Wind gets louder with flying speed. Footsteps change on wood, tile and carpet.
- **Music:** gentle acoustic and orchestral score that swells during flights and heists and goes quiet during sneaking. Each animal has its own theme (pelican: airy strings and guitar, mole: plucky bass and marimba, dog: jazzy brushes and piano).
- **Feedback sounds:** soft and satisfying chimes for coins, deliveries and upgrades. Never harsh beeps.
- **Mix settings:** master, music, effects and ambience sliders, plus a mono option.


## Technology: web 3D with Three.js

The game is built as a web 3D game in Three.js using its WebGPU renderer, so it runs in a browser and can later be wrapped as a desktop app. As of December 2026, the latest Three.js release is r187 (October 30, 2026), and WebGPU is on by default in Chrome, Edge, Safari 26 and Firefox on Windows, with automatic WebGL 2 fallback elsewhere ([source](https://www.utsubo.com/blog/threejs-2026-what-changed)).

**Stack**

| Part | Choice | Why |
|---|---|---|
| Renderer | Three.js `WebGPURenderer` (r187 or newer) | Best web graphics available; falls back to WebGL 2 automatically |
| Shaders | TSL (Three.js Shading Language) | One shader language for WebGPU and WebGL; needed for fur, feathers, water, soil |
| Lighting | `SunLight` with cascaded shadows, clustered lighting, HDR environment maps | Realistic sun and many street lamps at once |
| Post-processing | Three.js `RenderPipeline`: tone mapping, bloom, SSAO, SSR, depth of field, motion blur | Cinematic, film-like look |
| Physics | Rapier (WebAssembly) | Fast, reliable collisions and flight physics |
| Language and build | TypeScript + Vite | Fast dev server, safe code, easy for AI agents to work on |
| 3D assets | glTF 2.0 with Meshopt or Draco compression, KTX2 textures | Small downloads, fast loading |
| Backdrops | Optional Gaussian splats for distant skyline and real-world-captured scenery | Photoreal backgrounds at low cost |
| Audio | Web Audio API (positional audio) | 3D sound built into the browser |
| Saves | IndexedDB in the browser, with export and import of save files | Works offline; saves can be backed up |
| Desktop app (later) | Tauri or Electron wrapper | Sell or share as a normal Windows game |

**How we hit near-photoreal on the web**

- **Feathers and fur:** shell rendering (many thin layered copies of the body with a strand texture) plus feather cards for flight feathers. Wind and wetness drive them in TSL.
- **Streaming world:** the city is split into tiles that load and unload as you move, so only nearby areas use memory.
- **Level of detail:** every model has 3 to 4 detail levels. Animals and the area near the camera get full detail.
- **Baked plus live lighting:** static buildings get baked ambient lighting; the sun, lamps and animals use live lights and shadows.
- **Scanned materials:** real-world scanned textures for wood, stone, soil and metal.
- **Performance budget:** 60 frames per second on a mid-range gaming PC at High; a hard budget per scene for draw calls, triangles and texture memory, checked every week.

**Honest limits**

- A browser game can look stunning, but it will not fully match a top-budget desktop engine in dense crowds, film-grade fur or huge open worlds. We stay inside those limits by keeping the city compact, the camera close to the animals, and the detail where the player is looking.
- If the web version ever hits a hard ceiling, the game design in this document carries over to a desktop engine unchanged.

**Code structure (high level)**

- `core/`: game loop, input, save system, settings.
- `render/`: renderer setup, post-processing, sky, water, weather, fur and feather shaders.
- `world/`: city tiles, districts, day and night, NPC routines.
- `animals/pelican`, `animals/mole`, `animals/dog`: each journey's controller, abilities and missions.
- `economy/`: items, prices, market stalls, pawn counter, trading, crews.
- `story/`: chapters, missions, dialogue, cutscenes.
- `ui/`: HUD and menus.


## Save system

Saves are organized as **Cities**, and each City holds one journey per animal. This keeps each animal's progress separate while letting the shared world and finale work.

- **City save:** the shared world state: market upgrades, story flags, which districts are unlocked, crossover events, and whether the finale is unlocked.
- **Journey save (inside a City):** one per animal: its name, look, Coins, items, upgrades, trust or reputation, crew, home base and current chapter.
- Players can have up to 3 Cities. Most players will only ever use one.
- Starting a new animal inside an existing City means its world already shows what your other animals did (for example, the pelican village is already built when you start the mole).
- Starting a new City resets everything for a fresh run.

**When it saves**

- Autosave after every delivery, sale, trade, upgrade, chapter step and when you quit.
- Keeps the last 3 autosaves per journey, so a bad moment can be undone.
- Manual save anytime from the pause menu.

**Technical**

- Stored in the browser's IndexedDB as versioned JSON, so new game updates can upgrade old saves safely.
- Export and Import buttons in Settings to back up a save file or move it to another PC.
- Later: optional cloud saves when the game has accounts.


## Phased build plan

The game is built one animal at a time, starting with the pelican, and no phase starts until the one before it passes its gate. Graphics come first, so every later phase is built on a world that already looks right.


**Phases and gates**

1. **Phase 0: Graphics foundation.** Three.js WebGPU setup, cinematic post-processing, sky, sun, ocean water, fog and rain. One photoreal harbor block and a full-detail pelican with real feathers.
   Gate: screenshots hold up next to real photos.
2. **Phase 1: Pelican vertical slice (start here).** Flight feel, ride requests, trust levels 1 to 3, three regulars, village version 1. Title screen, choose and name your animal, small Animal Market, upgrades, saves.
   Gate: new players get it in 60 seconds and want to keep playing.
3. **Phase 2: Full pelican journey.** Harbor and Old Town, chapters 1 to 5, rival Captain Gristle, trust levels 4 and 5. Pelican crew, every pelican upgrade, Biscuit's pawn counter, trading and building.
   Gate: the whole pelican story plays start to finish.
4. **Phase 3: Mole journey.** Digging, soil and tunnel cross-sections, sewers, Sense view, Hunger and Stamina. Stealing at the market, rival The Duke, mole crew, chapters 1 to 5.
   Gate: digging feels great and the economy stays balanced with two animals.
5. **Phase 4: Dog journey.** Family house and routines, stealth, Family Love and Suspicion, rival Duchess. Neighbor houses, dog crew, chapters 1 to 5.
   Gate: all three journeys finished and crossing over.
6. **Phase 5: Finale and release.** Shared heist finale, performance pass, settings and accessibility. Desktop app wrapper and public release.

Each gate is a playtest with Riley, and a fresh review agent checks the work against this document before the next phase begins.

**Working rules for every phase**

- Stop at the end of each phase and show Riley a playable build plus screenshots.
- If anything looks simple or cheap, a second agent reviews it and raises the quality before moving on.
- The current Pelican Air web prototype is reused in Phase 1 for its flight feel and then rebuilt to the Phase 0 graphics standard.


## Copy-paste build prompt

Paste the prompt below into an AI coding agent (such as Claude Code) together with this document. It covers Phase 0 and Phase 1, the pelican vertical slice. Later phases reuse it with the phase name swapped.


```markdown
You are building "Animal City", a story-mode 3D web game. The full game design document is attached; follow it exactly. Build Phase 0 (graphics foundation) and Phase 1 (pelican vertical slice) now. Stop after each phase and show me before continuing.

NON-NEGOTIABLES
1. Graphics must be as close to photoreal as the web allows. Judge every scene against real reference photos of a harbor at sunrise. If anything looks like a cheap browser game, it is not done.
2. The game must be very easy to play. A new player understands what to do within 60 seconds with no tutorial screens. One goal line always on screen.
3. All art, characters and designs are original. Do not copy assets or designs from any existing game.
4. 60 frames per second on a mid-range gaming PC at the High preset.

TECH
- Three.js r187 or newer with WebGPURenderer (automatic WebGL 2 fallback) and TSL shaders.
- TypeScript + Vite. Rapier for physics. Web Audio for 3D sound. IndexedDB for saves.
- glTF assets with Meshopt or Draco, KTX2 textures. Streamed city tiles with LOD.
- Folder structure: core/, render/, world/, animals/pelican/, economy/, story/, ui/.

PHASE 0: GRAPHICS FOUNDATION
- Renderer setup with filmic tone mapping, bloom, SSAO, SSR, depth of field, motion blur and subtle film grain through the RenderPipeline.
- Physically based sky with a moving sun, SunLight with cascaded shadows, HDR environment lighting that follows time of day.
- Ocean water with waves, foam, reflections and refraction.
- Weather: clear, fog, rain. Volumetric fog in the morning.
- One harbor block: wooden piers, boats, a fish market front, the old pier for the pelican village. Scanned PBR materials.
- A full-detail brown pelican: correct anatomy, layered feathers using shells plus feather cards, wind ruffle and wet darkening, a throat pouch that stretches.
- Graphics presets Low to Ultra plus Auto.
- Deliver screenshots at sunrise, noon, sunset and night in fog and rain.

PHASE 1: PELICAN VERTICAL SLICE
- Title screen (Continue, New Journey, Load, Settings) and the Choose Your Journey screen with pelican playable and mole and dog shown as "Coming later".
- Name your pelican (text box plus random name dice) and pick one of 3 natural color variants.
- Flight: hold Space or A to flap and climb, release to glide, steer with WASD, mouse or stick, Shift to dive. Heavy takeoff run, gliding, ground-effect skimming, thermals over warm roofs. Stamina ring that drains while flapping and refills while gliding or eating fish.
- Smart camera that pulls back at speed and frames passengers during pickups.
- Ride jobs: fly to animals, press E to ask "Need a ride?", pick them up into the pouch or onto the back, fly to the destination, get Coins plus a tip based on speed, smoothness and safety. Passengers react to how you fly.
- Trust levels 1 to 3 as described in the doc: Stranger, Known, Trusted. At Trusted, regulars come to your perch and you can raise prices.
- Three named regulars with short personalities and favorite routes.
- Pelican village version 1: rotten pier to first nest, launch deck and Pelican Air sign, each a visible change.
- A small Animal Market: crow and raccoon stalls with a "Wants today" board, sell fish and found items for Coins.
- Upgrades screen showing the 4 tracks by 5 tiers grid, with the first tier of Body and Home working.
- HUD: goal line top center, Coins top right, stamina ring bottom left, compass bottom right. Fades when idle.
- Autosave on every delivery, sale and upgrade into a City save with a pelican journey inside it. Export and import of saves.
- Audio: harbor ambience, wind that rises with speed, pelican sounds, soft coin chimes, a calm flight theme.

DONE MEANS
- A first-time player earns 100 Coins in under 10 minutes and buys their first upgrade in under 15.
- Nobody needs to ask what to do next.
- Screenshots hold up next to real photos.
- No console errors, stable 60 fps at High.
```


## Open questions for Riley

- Is Animal City a good working title, or do you have another name in mind?
- Should the pelican be a boy, a girl, or chosen by the player?
- Is light stealing fine for the tone (no one gets hurt, the dog can return items), or should it lean more cozy or more heist?
- Should more animals (raccoon, pigeon, crow, cat) be planned now, or kept for after the first three?
- Is a Windows desktop app the end goal, or should it stay playable in a browser for sharing with friends?

