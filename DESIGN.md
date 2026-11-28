# Orbit Homestead

Idle space mining game with a colony to look after. iPhone and Android, one codebase.
Store subtitle: "Idle Space Miner".

Status: design for the owner to approve. Nothing built yet.

## The two halves

1. **The Belt.** Your fleet breaks asteroids on its own and earns credits. You spend credits on upgrades and weapons.
2. **The Colony.** Your home station. A small, lively space village with residents, buildings and a greenhouse. The fleet keeps earning while you're here.

## The Belt

### Core loop
- The fleet is always flying forward: the space background scrolls past in layers.
- Each asteroid drifts slowly in from the top, settles in front of the fleet and sways side to side.
- Your ship fires automatically and always turns to aim at the asteroid. Tapping empty space fires extra shots; dragging steers the ship. Neither is ever required.
- Screen reader players get a hidden "Fire an extra shot" button instead of tapping the scene.
- Each broken asteroid pays credits.

### Upgrades (credits)
| Upgrade | Effect per level | Notes |
|---|---|---|
| Laser Power | +10% damage | |
| Fire Rate | +5% shots per second | Starts at 1/s, caps at 10/s |
| Cargo Value | +10% credits per asteroid | |

Each level costs 20% more than the last (Fire Rate 25%). "Buy 1 / Buy 10 / Buy max" buttons.

### Sectors
- 10 asteroids per sector, then a giant asteroid to break within 30 seconds.
- Fail and you keep mining the current sector until you're stronger.
- Asteroid health and payout grow each sector.
- The asteroid type changes every 10 sectors (rocky, icy, metallic, crystal, then more), each with its own look and break sound.

### The Hangar
- Three ship slots: your ship, plus two drones unlocked with Eon Crystals (100 and 300).
- Each ship equips one weapon.
- One weapon ladder: 8 weapons x 5 marks = 40 tiers. Pulse Laser, Ion Beam, Plasma Cutter, Railgun, Graviton Lance, then three more. Each tier doubles damage.
- Two identical weapons merge into the next tier. "Merge" on one weapon, "Merge all" for everything. Dragging one weapon onto another also works.
- Weapons come from supply crates (credits, price rises a little each time, contents scale with sector) and rare asteroid drops.
- Switches "Auto-merge" and "Auto-equip best" let players ignore the Hangar entirely.
- Upgrades multiply every ship; the weapon sets each ship's base damage.

### Skins (Eon Crystals)
The first few skins cost credits; the rest cost Eon Crystals (plain numbers in the tables are Eon Crystals). Each skin changes how a ship looks and gives a buff while equipped. Cooler skins cost more Eon Crystals and give bigger buffs. Buying one keeps it forever; swap any time.

Ship skins (your ship):
| Skin | Price | Buff while equipped |
|---|---|---|
| Rustbucket | free | none |
| Patchwork | 5,000 credits | +3% damage |
| Hauler | 50,000 credits | +3% credits |
| Redline | 500,000 credits | +5% damage |
| Prospector | 50 | +5% credits |
| Ironclad | 150 | +10% damage |
| Comet | 400 | +15% credits |
| Aurora | 1,000 | +25% damage |
| Nebula Runner | 2,500 | +40% credits |
| Solar Crown | 6,000 | +60% damage |
| Void Monarch | 15,000 | +100% damage and credits |

Drone skins (each drone wears its own, buff applies to that drone):
| Skin | Price | Buff to that drone |
|---|---|---|
| Scrap Drone | free | none |
| Tin Can | 10,000 credits | +5% damage |
| Buzzer | 250,000 credits | +8% damage |
| Scout | 30 | +10% damage |
| Hornet | 100 | +25% damage |
| Starling | 300 | +50% damage |
| Wraith | 800 | +100% damage |
| Seraph | 2,000 | +200% damage |

Every skin is reachable with free Eon Crystals from side modes and daily logins; buying Eon Crystals only gets there sooner.

### Side modes (Eon Crystals)
- **Meteor Shower:** protect the station for 60 seconds.
- **Debris Run:** 60 seconds of fast salvage.
- Each can be played once every 4 hours. Both pay Eon Crystals.
- Daily login Eon Crystals.
- Eon Crystals buy drone slots, 30-minute 2x credit boosts, seeds and decorations.

### Offline earnings
- Earns at the current rate for up to 8 hours while the app is closed.
- On return: "Welcome back. Your fleet earned 1.2M credits in 6 hours."

## The Colony

### Feel
A busy little space village. Residents walk between buildings, chat in pairs, eat at the cantina, tend plants, fix things and wave at you. Small events: a cargo ship docks, a kid chases a floating space jellyfish, sparks fly at the workshop. Soft ambient music. Nothing to fail. A small counter shows credits coming in from the fleet.

### Residents
Humans, aliens and robots, each with a name, a personality and a short backstory told over time. Starting examples: Grenn (slow, gentle alien farmer), Pip (fussy repair robot), Captain Vasquez (retired pilot who tells stories), and a station cat who wanders everywhere.

### Buildings
Unlocked as the colony grows; each brings new residents and new activity.
- **Greenhouse:** gardening (below).
- **Housing:** more housing, more residents.
- **Cantina:** residents gather and talk.
- **Market:** visiting traders.
- **Workshop:** where Pip lives.
- **Docks:** where visitors arrive.

### Visits
About every 15 to 30 minutes while you're in the colony, a resident walks up with a prompt:
- **Requests:** "Could you spare 3 Starblooms?" Reward: credits, Eon Crystals or seeds.
- **Trades:** a merchant offers a rare seed for credits.
- **Stories:** a short tale that unlocks part of that resident's backstory.
- **Gifts:** from residents you've helped often.

Every prompt can be accepted, declined or saved for later. Ignoring one costs nothing.

### Friendship
Helping a resident raises their friendship level, unlocking more of their story and a small permanent bonus at the top level (for example, Pip at max gives +5% fire rate).

### Greenhouse
- 4 plots, expandable to 12.
- Alien seeds grow in real time, 10 minutes to 12 hours.
- Plants sometimes want water, mist or light. Care speeds growth and improves the harvest. Neglect never kills a plant; it just grows slower.
- Harvests give credits, the odd Eon Crystal, or a short fleet boost. Examples: Ember Fern (+25% fire rate for 30 minutes), Starbloom (credits), Void Orchid (rare, small chance of a weapon crate).
- Seeds come from crates, side modes and rare asteroid drops.
- "Water all" and "Harvest all" buttons.
- A collection book of every plant grown.
- Decorations: lights, pots, furniture.

## Relocation (the reset system), first update after launch

- Unlocks at sector 50.
- "Relocate the fleet" resets credits, upgrades and sector, and awards **Star Charts** for the furthest sector reached.
- Each Star Chart gives a permanent +10% to all credits.
- Weapons, drones, Eon Crystals, the colony, residents, friendships and the greenhouse are kept. The colony is the part of the game that never resets.

## Colony Shield and raids (online, no live connection)

### Your shield
The colony's forcefield has three upgrade tracks, each bought with credits and levelled separately.

| Track | Each level gives | Every 10 levels |
|---|---|---|
| **Greenhouse** | +2% plant growth speed and +2% harvest value | one extra greenhouse plot (up to 12) |
| **Civilization** | +2% pay from resident requests, trades and gifts, and residents come to you more often (visit gap shrinks from 30 minutes towards a floor of 10) | one extra house slot |
| **Fortitude** | more shield strength against raids | none |

- Greenhouse and Civilization buff the colony only, never the ships or drones.
- Fortitude does nothing outside raids. It only decides how hard your forcefield is to break.

### Raiding
- An "Outposts" screen lists five other colonies at a similar point in the game (by furthest sector), refreshed a few times a day. Each entry reads: colony name, Fortitude level, and what a win pays.
- A raid is a 60-second attack, played on your own phone against a saved copy of their forcefield, whose strength comes from their Fortitude. Your fleet's damage, weapons and skins count. Break the forcefield before time runs out to win.
- A win pays credits and a few Eon Crystals.

### Being raided
- If your forcefield is broken, your Greenhouse and Civilization buffs drop by 5% of their value. Fortitude is never reduced. That loss is capped at 15% a day, and it heals on its own over 24 hours. A cheap repair heals it straight away.
- After being raided, your colony is protected for 8 hours. One player can raid the same colony at most once a day.
- No track ever drops a level and you never lose credits, Eon Crystals, weapons or skins.
- Next time you open the game you see who raided you, with a "Raid back" button.

### How it works without a game server
Nothing happens live and players never connect to each other. Each phone uploads a small snapshot of its colony (name, Fortitude, furthest sector) and fetches a few others. A raid result is a short message: "this colony was broken." The victim's phone picks it up next time it opens. That needs a small online database, nothing more. A managed service runs it with no machine to keep running, for example Cloudflare (free tier) or Google Firebase (free tier). The game checks results for cheating with simple limits (raids per day, damage no higher than the raider's saved stats allow).

## Money

Both rewarded ads and Eon Crystal purchases. No forced ads, ever.

### Rewarded ads (optional, the player chooses to watch)
- Double offline earnings.
- 2x credits for 30 minutes.
- One extra side-mode run before the 4-hour cooldown ends.
- A free supply crate, a few times a day.

### Purchases
- Eon Crystal packs at several sizes.
- **Ad-free pass** (one-time): gives every ad reward without watching an ad.
- A starter pack: Eon Crystals plus a good weapon, offered once.

Nothing that can only be bought with money is needed to progress. Drones, the colony and relocation are all reachable for free.

## Accessibility

- Every button, number and screen works with VoiceOver and TalkBack.
- Spoken updates are short and spaced out so the screen reader isn't flooded.
- Each asteroid type has its own break sound; haptics on big hits and boss kills.
- Colony life is carried by sound too: chatter, footsteps, cantina music, docking ships.
- A "What's happening" feed narrates the colony ("Grenn is watering the greenhouse. A trader just docked."). New lines are read aloud only if the player turns that on.
- Visitor prompts are normal dialogs with the resident's name, their message and clear buttons.
- Greenhouse plots read their state: "Plot 3, Starbloom, needs water, ready in 40 minutes."
- Nothing in the game depends on seeing the screen.

## Technology

- Game code in TypeScript. The playfield is drawn on a canvas; every menu, button and number is real interface markup so screen readers work natively.
- Packaged for both stores with Capacitor.
- iPhone builds on GitHub's Mac runners (same setup as the owner's other iOS apps), uploaded to TestFlight. Android builds here or on GitHub.
- Saves on the device, with cloud saves through Game Center and Google Play Games.
- Achievements and leaderboards (furthest sector, total credits) on both.
- Notifications: plants ready, offline storage full, side modes ready again.
- Ads through Google AdMob, purchases through the stores' own billing.

## Store requirements

- **Apple:** existing developer account. The game is fully bundled and works offline with native features, so it isn't a thin web wrapper.
- **Google Play:** $25 one-time account if needed. New personal accounts need a closed test with at least 12 testers for 14 days before going public.
- Both stores need a privacy policy, data-collection answers (ads use device identifiers) and an age rating. iPhone shows Apple's tracking prompt before personalised ads.

## Build order

1. **Playable Belt prototype:** asteroids, three upgrades, sectors, offline earnings, sound. Playable in a browser and on the owner's phone.
2. **Hangar:** weapons, crates, merging, drones.
3. **Colony:** buildings, residents, visits, greenhouse.
4. **Side modes and Eon Crystals.**
5. **Ads, purchases, cloud saves, achievements.**
6. **Colony Shield and raids.**
7. **Store builds,** TestFlight and the Google Play closed test.
8. **Launch.** Relocation follows in the first update.
