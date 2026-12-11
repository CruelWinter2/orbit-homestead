# Orbit Homestead

Idle space mining game with a colony to look after. iPhone and Android, one codebase.
Store subtitle: "Idle Space Miner".

Status: playable on Android, iPhone and the web; getting ready for the stores (see Store requirements).

## The two halves

1. **The Belt.** Your fleet breaks asteroids on its own and earns coins. You spend coins on upgrades and weapons.
2. **The Colony.** Your home station. A small, lively space village with residents, buildings and a greenhouse. The fleet keeps earning while you're here.

## The Belt

### Core loop
- The fleet is always flying forward: the space background scrolls past in layers.
- Each asteroid drifts slowly in from the top, settles in front of the fleet and sways side to side (with reduced motion it sways half as far and more slowly). The fleet (bolts, drones and the Eon Laser alike) opens fire once it is about three quarters of the way in, so even a very strong fleet lets each asteroid arrive before breaking it. Taps wait for that moment too. The weak spot appears once it has settled.
- Your ship fires automatically and always turns to face the asteroid, all the way round from anywhere on screen, and so do the drones, so every bolt leaves its barrel in a straight line. Tapping empty space fires an extra volley the way the ship fires (every barrel for Twin and Triple Shot). Taps fire at most 8 a second, evenly spaced (`maxTapsPerSecond`); quicker taps wait in a short line of up to 3 (`tapQueue`) and fire in turn, and taps made while the next asteroid drifts in fire as soon as it can be hit, so spam tapping gives a steady stream rather than bursts and pauses. The Eon Laser is held instead: while you hold, the beam runs extra thick and adds 5 extra volleys of damage a second; let go and the beam pauses for 0.2 seconds before its idle beam resumes. The Eon Laser sound is the "Plasma Hum" (placeholder, to be reworked): a low, warm energy-blade hum. The passive beam plays it quiet and muffled; holding plays it full, with a pitch rise as it charges and a downward glide on release. It is one continuous sound: holding glides it up to full intensity and letting go glides it back down, without restarting. The hum stops only when no beam is firing: between asteroids and whenever no asteroid is in range. It follows the sound switches: the ship's laser plays only with Ship sounds on and the drones' lasers only with Drone sounds on. Letting go never stops it; it eases back to the passive level, through the short pause too. The beam itself does the same visually: it swells to full thickness when held and shrinks smoothly back to the thin passive beam on release, staying visible through the pause. The ship and drones never touch the asteroid: their noses always keep a small gap (`ROCK_GAP`, 10 px at normal size) from its edge, whatever its size, and the fleet backs off if the asteroid sways towards it. Dragging steers the ship: the drag has to start on the ship itself (a round area a little bigger than the ship), and only that finger steers, so rapid tapping with both thumbs never moves it. Neither is ever required.
- Screen reader players get a hidden "Fire an extra shot" button instead of tapping the scene.
- Shot colours say who fired: the ship's bolts are always orange (tapped ones a little longer and thicker), drones' bolts always blue, and the ship's Eon Laser in its ship's colours: Solar Crown gold, Void Monarch violet-blue with a pale lavender core, Celestine shining white with a gold glow (`BEAM_THEMES` in render.ts). Drones' Eon beams stay blue. Damage Numbers: ship yellow-orange, drones white, and any weak-spot hit light red and a size bigger. A weak-spot hit never changes a shot's colour; it also shows a lock ring and plays a higher ping.
- Each broken asteroid pays coins.

### Weak spots
- Each asteroid has a glowing weak spot on its lower edge, off to one side. Shots land on the side of the asteroid facing the fleet.
- Shots land on one point on the edge facing the ship. Steer until that point touches the spot (a lock ring of cyan arcs, two sets turning opposite ways, pops in round it) and every hit from the ship and drones does 1.25x damage, on top of all upgrades, weapons and skins. A drone whose own shots land on the spot (the point on the edge facing that drone) gets the 1.25x too, wherever the ship is; its bolts go into the spot, and the lock ring only shows for the ship.
- On giant asteroids the spot moves each time the giant loses another third of its health, so it moves faster the harder you hit; if 8 seconds pass without that, it moves anyway (`WEAK_SPOT.moveEvery` and `moveSeconds`). Either way, the next move is a third of the giant's health or 8 seconds from then, whichever comes first. Steering is never required; it just pays.
- The spot pops in (a quick grow with a slight overshoot, about a fifth of a second, `POP_SECONDS` in render.ts) when an asteroid arrives and each time the spot moves; the lock ring pops in the same way each time you line up, and with the spot when it moves. Reduced motion shows both straight away and stops the arcs turning.
- Screen reader players get a hidden "Line up on the weak spot" button that moves the ship there.

### Upgrades (coins)
| Upgrade | Effect per level | Notes |
|---|---|---|
| Laser Power | +15% damage | |
| Fire Rate | +10% shots per second | Starts at 1/s, caps at 10/s (level 25) |
| Cargo Value | +15% coins per asteroid | |

A maxed upgrade's card is put away and the others share the row, each wider (Fire Rate at level 25 is the usual one; Laser Power and Cargo only at the very end of the numbers). The moment it maxes, the card celebrates: it turns gold and glows, bounces, a "Max Level!" badge stamps over its price, confetti bursts out and a short rising fanfare plays (with a buzz). It then stays in the row, gold with its badge, for 3.5 seconds (`MAX_HOLD_MS`) so the player sees it, before it crouches and drops off the bottom of the screen towards the middle, and the other two cards spring across into its room with a cartoony stretch and wobble (`sendOff` in main.ts). With reduced motion the gold card stays for the same 3.5 seconds, then is simply put away. Screen readers hear that it's maxed, and focus moves to the next card. With all three maxed, the x1 / x10 / Max picker goes too. Laser Power and Cargo Value start at 10 and 12 coins, each level costing 30% more than the last. Fire Rate stops at level 25, so it costs more: 100 coins, each level 2.2x the last (about 30 billion for all 25), which keeps it level with the other two instead of maxing out in the first few minutes. The x1, x10 and Max buttons pick how many levels a tap buys; the choice is saved and comes back next time the game opens. Each upgrade card's price is for all the levels a tap buys, shown as just the amount (no x10 tag); screen readers hear how many levels it buys.

### Sectors
- 10 asteroids per sector, then a giant asteroid (5x normal health) to break within 30 seconds. The countdown rides just under the giant's health bar and moves with it; the pair sits 15% closer to the giant's centre than a full clearance would put it, but never close enough for the countdown to touch the rock's outline. A crystal giant's crystals pass behind the bar and countdown.
- With 10 seconds left on a giant, a short hurry-up jingle plays (about 2 seconds): a soft, filtered arcade arpeggio with a light tick on each note, played three times, each pass a step higher, over a quiet space pad kept well under the arpeggio (`PAD_LEVEL`); after the last note the echoes and pad die away and the last 0.1 second fades to silence. It is a recorded file, `public/sfx/giant-hurry.m4a`, made by `scripts/sounds/giant-hurry.py` (tempo, notes, pad, echo, tail and fade are settings at its top); its loudness is `HURRY_LEVEL` in `src/audio.ts`.
- Close calls get their own jingle in place of the usual sound: a short fanfare when the giant breaks with 2 seconds or less left, and a sagging "so close" tune when it gets away needing no more than 2 more seconds of the fleet's fire (`BALANCE.closeCallSeconds`). Both are spoken too.
- Fail and you keep mining the current sector until you're stronger.
- A giant that runs out the timer drifts off the top of the screen and fades over 0.7 seconds (`BALANCE.bossEscapeSeconds`); the next asteroid arrives as it leaves. With reduced motion it only fades. A Challenge Giant button appears only after the giant has got away and stays until it is fought again; it calls the giant back at once. It is a tab against the right edge, the same width as the side menu's buttons, so a centred fleet sits exactly as far from it as from the open menu. Coming back to the game after a minute or more tucks the side menu away and puts the fleet back in the middle. With "retry giants automatically" on, the giant also returns by itself after ten more asteroids.
- Asteroid health and payout grow each sector.
- The asteroid type changes every 10 sectors (rocky, icy, metallic, crystal, then more), each with its own look and break sound.

### The Hangar
- Shots and Eon Laser beams leave from each gun's own barrel tip, following the ship's and drones' bob, recoil and banking. Every Eon Laser beam starts just ahead of its barrel, its rounded, black-outlined end clear of the gun, and its soft glow fades in from the barrel tip instead of spilling back over the ship or drone. Drones with engine pods on their sides (Scrap Drone, Tin Can, Scout, Wraith, Eon Sentinel) burn a small yellow-orange flame from each pod and trail a light, soft smoke. Main engines burn orange; every Legendary ship and drone (Horizon and Farlight included) burns blue instead, pods too, in play and in the launch show (`FLAME` in art.ts).
- Three ship slots: your ship, plus two drones unlocked with coins (5M for Drone 1, 5T for Drone 2), in order; a locked drone card says what to unlock first. Each drone is a second gun with its own weapon (about +100% damage with a weapon as strong as the ship's); its card shows the damage a second it adds, and once a drone has a weapon and fires beside the ship, the Drones tab shows the fleet's total damage a second with each ship's share.
- Each ship equips one weapon. The ship and each drone have their own weapons: each builds its own from parts, upgrades its own marks and keeps its own storage, so upgrading the ship's Starbreaker leaves a drone's Starbreaker as it was. Building a weapon on one ship counts towards unlocking the next rarity for the whole fleet.
- One damage ladder of 40 ranks, ten per rarity: Common ranks 1 to 10, Rare 11 to 20, Epic 21 to 30, Legendary 31 to 40, each rarity's marks running Mk I to Mk X. Pulse Laser Mk I matches the ship's starting damage (5) and Starbreaker Mk X hits for exactly 1 billion a shot (`TOP_DAMAGE`); every rank between is the same step up, about 1.62x the one below (`WEAPON_STEP`, worked out from those two ends), so each mark upgrade is about +62%, and a rarity's Mk I beats the rarity below at Mk X.
- Fifteen weapons: 5 Common, 5 Rare, 3 Epic, 2 Legendary. Each has its own power, which scales its damage against the others of its rarity at the same mark (cards show damage a shot, with the weapon's own damage perk or drawback applied), plus a perk and a drawback that suit different ways of playing (see Weapons below). Lists run by rarity, then weakest to strongest, counting power, damage and fire rate changes, the Common-asteroid drawback and the average crit (`weaponStrength`). Every rarity's weakest Mk I still beats the rarity below's strongest Mk X.
- Each ship owns each weapon once. It's built from parts at Mk I and upgraded one mark at a time up to Mk X, paid in coins or in parts of the weapon's own rarity. A weapon from a crate, a drop or the Shop goes to the first unlocked ship without it (the ship, then the drones), or else to the one with the lowest mark of it. An upgrade costs what a number of asteroids in your best sector pay you (with the price bonus, below): 25 for a Common weapon's first upgrade, 80 Rare, 250 Epic, 700 Legendary, and 1.35x more for each mark the weapon already has (a Legendary's last upgrade is about 7,700 asteroids' pay, and Mk I to Mk X about 27,800 in all). Because the price follows your sector's pay, an upgrade never becomes trivial.
- **Price bonus:** weapon upgrades, Supply Crates, seeds and greenhouse upgrades scale with your coin bonus, but the pilot and region part of it is held at the best you've ever flown with (saved as `peakBonus`). Switching to a weaker pilot or flying back to an earlier region never makes anything cheaper, so shopping in The Belt and selling in Eon Core doesn't pay. Crop sale prices and every reward follow the bonus you have right now.
- **Paying in parts:** the same upgrade costs parts at the coin price's worth. One part is worth what a supply crate costs over the parts it holds on average (20 asteroids' pay for 2.5 parts, so 8 asteroids' pay each; `PART_WORTH` in balance.ts). Every parts cost is a tidy number, like the build costs (10, 50, 100 and 200 a weapon): rounded to the nearest 5 under 50, 10 under 75, 25 under 500 and 50 above (`roundParts`). Upgrades Mk I to Mk X cost Common 5, 5, 5, 10, 10, 15, 20, 25, 35; Rare 10, 15, 20, 25, 35, 45, 60, 75, 100; Epic 30, 40, 60, 75, 100, 150, 200, 250, 350; Legendary 100, 125, 150, 225, 300, 400, 550, 700, 950. The weapon card shows Equip across the top and the two Upgrade buttons side by side under it: coins, and parts (the part icon with how many you have over how many it takes).
- A rarity unlocks for building once half the rarity below is built: 3 of the 5 Common weapons unlock Rare, 3 of the 5 Rare unlock Epic, 2 of the 3 Epic unlock Legendary. Owning any weapon of a rarity also counts as unlocked.
- Weapons are built from parts (see Parts and crafting). Supply crates (coins: at least a minute of what you're earning, or 20 asteroids' pay with the price bonus; the price rises a little with each one bought) and rare asteroid drops give parts.
- Asteroid health grows 1.29x per sector up to sector 200, where Legendary Mk X becomes the usual tier and weapons stop climbing, then 1.131x per sector (`hpGrowth`, `hpLateGrowth`). Cargo Value's price climbs 1.35x a level up to level 40 (Laser Power's is 1.3x throughout), then 1.75x a level until it meets its 1.6x curve at level 116, and 1.6x from there (`early` on the upgrade in balance.ts), so the early game moves quickly and the late game keeps its pace. Cargo speeds things up without being the one thing that decides how far a fleet gets. Tuned with a progress simulator that plays to sector 500 spending coins sensibly, counting about 4 hours of offline earnings for every hour played: a smart spender with the best ships and drones needs about 50 hours of play to reach sector 500, a smart spender with free ships about 300, and a player who keeps Cargo at half of Laser Power gets there too, only slower. Laser Power level 2500 still breaks the final giant.
- Numbers top out near 1.8e308. Laser Power maxes at level 2500 (`maxLevel` in balance.ts) and Cargo at level 1504, the last level whose price still fits. Coins stop at the top instead of turning infinite.
- Sector 2000 is the last (`BALANCE.finalSector`). Breaking its giant pops a toast ("You reached the edge of the galaxy!") and says so out loud; after that the fleet stays in sector 2000 and keeps mining with no more giants, and the giant's dot leaves the stage track. Saves past sector 2000 come back to it.
- The "Auto-Equip Best" switch puts the strongest weapons on the ship and drones.
- Upgrades multiply every ship; the weapon sets each ship's base damage.

### The Hangar screen
One screen with three tabs (the separate Skins menu is gone):
- **Side menu:** Hangar, Colony, Regions, Profile and Shop sit in a menu tucked into the left edge. Its tab (40 by 60, with an arrow) sits at the screen's edge with its middle level with the Challenge Giant button's middle on the other side (whether or not that button is showing) and never moves; tapping it slides the menu out above it and back. The buttons are 68 tall with 10 between them, shrinking when the room between the top bar (music player included) and the tab runs short (`placeSide` in main.ts), never below 62 tall with their icons, so an icon never runs into its name: when one column of those doesn't fit, they sit in two columns, the outer column outlined all round; when even two columns don't fit, they drop their icons and show the name only (a locked one keeps its lock badge), down to 30 tall and 4 apart, in one column if that fits and two if not. Only the tab moves the menu. The menu's room is taken the moment the tab is tapped: an asteroid that would sit under it is pushed clear within about a tenth of a second (`PUSH_EASE` in render.ts) and the ship flies clear at its usual speed. While the menu is out, only a ship or asteroid that would sit under it moves out to its right; anything already clear of it stays where it is, even mid-sway: an asteroid clear of the menu carries on swaying from the spot it was at, never drawn towards the middle. Tucking the menu away gives the whole width back, but nothing is pulled back: a pushed ship or asteroid stays where it went (the asteroid until it breaks). A pushed asteroid settles a little clear of the menu and keeps swaying gently both ways there; once the menu is tucked away it sets off again from where it stands, just as likely to head left as right, and sways around that spot. Nothing jumps: each restart eases in from where the asteroid was.
- **Weak spot always in reach:** when the ship can't get far enough across to line up (a narrow screen, drones at the edge, or the side menu out), the spot is drawn and counted closer to the middle, so it can always be hit.
- **Every gun fires:** the ship and drones start a little apart (0, 0.15 and 0.3 seconds) and keep their own timers from one asteroid to the next. Shots fall due in time order, and when guns are due together the one that waited longest fires first, so a fleet that breaks asteroids in one shot takes turns and every gun is seen firing.
- **Drones at the edges:** a drone never leaves the screen. With a drone on that side, the ship stops a little short of the edge and the drone tucks in against the hull.
- **Ship:** two drop-downs. Under **Ship**, a big card with your ship and its Damage, Fire Rate and Fire Mode; tapping the card opens the ship skins beneath it. Under **Weapon**, the equipped weapon's card; tapping it opens the weapons beneath it (the auto-equip switch and the weapon picker). Tapping either again closes it. Each of these cards is the button itself (nothing around it opens it) and carries a round arrow on its right edge, pointing down while closed and up while open. Under **Supplies**, always shown, the Supply Crate button and your parts. The Drones tab has the same Supplies section under the drone's weapon.
- **Weapons** open under the equipped weapon. Four rarity boxes along the top work as tick boxes: tick any to see only those rarities, or tick none (or all) to see every weapon in one list. Each box is faintly tinted in its rarity's colour (a gold ring inside the border when ticked) and shows its stars, its name and how many of its weapons you've built, or Locked; one line under them says what it takes to unlock the next rarity. Below is one tile per weapon, five to a row on every screen (three even rows for all 15), with its picture, its mark (or a small mint badge with a star for the one equipped here), greyed if unbuilt and with a shut gold padlock if its rarity is locked. Tapping a tile picks it, and the card under the tiles shows that weapon: a big picture, name, mark and pips, damage (or its damage at Mk I), its perks in a green box and its drawback in a red one (Legendaries, with no drawback, get one wide green box), and its buttons: Equip and its upgrade price in coins and in parts, or "Mk X" when it's maxed (a parts button short of parts greys out but its part keeps its rarity colour); Build with the parts it takes when it isn't built; how to unlock it when its rarity is locked.
- **Drones:** the fleet's total damage a second (once a drone is firing), then the two drone slots (or their unlock buttons) with each drone's weapon; tap one to select it. Once a drone is unlocked, the selected drone gets the same two drop-downs as the Ship tab: under its name, a big card with its skin, damage, fire rate and fire method that opens the drone skins beneath it when tapped (one skin for all drones), then a field to rename it (up to 16 characters; blank goes back to "Drone 1" or "Drone 2"), its name used everywhere it appears; under **Weapon**, its equipped weapon's card that opens the weapons beneath it, equipping onto that drone.
- **Pilot:** your pilot, then every pilot.
Every card is tinted and framed in its rarity colour. Each of the 15 weapons has its own picture: a ship hardpoint on a small mount, drawn in the game's style, the mount's trim in its rarity colour. Rarity boxes show rarity as stars (1 grey star Common, 2 blue Rare, 3 purple Epic, 4 gold Legendary arranged like the ship). Weapons show their mark as ten pips, a big damage number, and their perk (▲, green) and drawback (▼, red), with "Equip ▲" when it's an upgrade.

### Skins and pilots
Three kinds of cosmetics, each with its own job so they never overlap:
- **Ship skins** boost combat: damage and fire rate, and the top ones change how the ship fires.
- **Drone skins** boost the drones' damage and fire rate. One drone skin is worn by every drone, including drones unlocked later.
- **Pilots** (the character in the cockpit) boost coins and luck (the name players see for parts luck: more and better parts).

The first few of each cost coins; the rest cost Eon Crystals (plain numbers in the tables are Eon Crystals). Buying one keeps it forever; swap any time. Only the equipped skin or pilot counts. A ship or drone you don't own shows its price button with its Craft button under it; once owned, its Equip (or Equipped) button fills the height of both.

#### Rarity colours
One colour scheme ranks everything in the game: **Common** grey-white, **Rare** blue, **Epic** purple, **Legendary** gold. Asteroid tiers use it, and so do fire methods: Twin Shot is Rare, Triple Shot is Epic, the Eon Laser is Legendary.

Everything you can buy or collect carries a rarity, shown as a coloured frame and label:
- Ships: Hauler, Patchwork, Prospector Common; Redline, Ironclad, Comet Rare; Aurora, Nebula Runner, Tempest Epic; Solar Crown, Void Monarch, Celestine Legendary.
- Every ship's cockpit window sits clear of the hull seam below it, with the same gap above the seam as the seam has above the patch beneath; the pilot is scaled to fit the window (`COCKPIT` in `art.ts`).
- Each Legendary ship carries a drifting aura in its own theme: Solar Crown throws off embers and small teardrop licks of flame, Void Monarch trails dark wisps and pulls motes of starlight into itself, Celestine floats in white, gold and pink sparkles. Behind each, a light breathes in size and brightness while flying: Celestine's gem ring (which circles the hull, its near half crossing in front of the ship at 80% opacity, its four white gems each wandering in a small loop around their place and always drawn solid, with gems near the ring's two joints drawn over the front half so the ring never cuts across them; the ring turns slowly, carrying the gems round, and rocks its lean from one side to the same angle on the other and back; the soft golden glow behind the ship swells by about 7% and shrinks back on its own slow loop, in every mode including reduced motion), Solar Crown's corona with slowly turning rays (each with a rounded inner end), each ray reaching out and drawing back at its own pace like flaring sunlight (still under reduced motion), Void Monarch's black hole: faint violet and cyan rings that brighten on their own beats over a soft dark haze, five thin streaks of light (`VOID_SWIRL` in render.ts) each starting just outside the ring and curling inward as they fade, and every 8 seconds or so a slow swell of darkness that deepens the haze and brings a dark rim in round the edge before ebbing away (under reduced motion it holds still at a middling darkness). Eco Mode halves the particles; reduced motion keeps them. The still pictures of a haloed ship in menus (Celestine, and the hidden Horizon) show the ring and gems without the soft golden glow behind them; the opening launch show keeps it.
- Drone skins: Scrap Drone, Tin Can, Rotor Common; Scout, Hornet, Firefly Rare; Starling, Wraith, Valkyrie Epic; Seraph, Eon Sentinel, Halo Warden Legendary. In flight the Eon Sentinel's gold ring turns: a bright gem rides round it, passing behind the drone on the far side, and light runs along it (the left drone's ring is a mirror image and turns the other way).
- Three skins of each rarity, for ships and drones alike. A skin's rarity sets how it fires: Common Single Shot, Rare Twin Shot, Epic Triple Shot, Legendary the Eon Laser.
- Pilots: Zib, Pip-9, Barry Common; Quill, Mason, Fenn Rare; Lumi, Vex, The Navigator Epic. Legendary pilots come later.
- Weapon damage by rarity, before perks: Common up to about 391 (Mk X), Rare up to about 49.6K, Epic up to about 6.3M, Legendary up to about 800M (the Starbreaker's +25% takes it to 1B).

### Weapons
Rarer weapons carry more perks and milder drawbacks, and Legendaries carry six perks and no drawback at all, so they're worth chasing. Every weapon of a rarity has the same base damage at the same mark, so a drawback is a real cost and the choice is about the perks. Perks and drawbacks to damage, fire rate, giants, asteroid rarity, the weak spot, crits, taps, the Finisher and the Singularity Surge apply to the ship or drone carrying that weapon; giants count as Rare and better asteroids, never as Common ones. Fleet perks (coins, part drops, Refined Salvage, extra time against giants, offline earnings, leftover damage, Motherlode, Comet Magnet, Gravity Lock) add up across the ship and both drones: two +20% coin weapons give +40%, and two 10-second giant perks give 20 seconds. Tap bonuses only count with the weapon on the ship (drones don't take taps); holding the Eon Laser counts as tapping.
Under its name and damage a shot, the Hangar's weapon card shows its damage a second on the ship or drone it's being picked for (with that ship's skin, the upgrades, running meal boosts, its fire rate, average crits and the Finisher, against ordinary asteroids), and its damage a second against giants when that's different (the Singularity Surge's build-up isn't counted), so weapons can be compared in the game. In the Hangar's weapon card each perk and drawback has its own line. A line with more to explain (named perks, taps, fleet perks, "Rare and better") is a button with a round ? badge; tapping it opens a short explanation under it (the badge turns to −), and it stays open while the Hangar redraws. Screen readers hear it as a button that expands. The equipped weapon's card and the build list show the same perks in one short line, named perks by name only.
The Ship tab and the Drones tab (for the selected drone) each have an **Active Effects** section under the weapon: first the buffs and debuffs on that ship alone (its skin's damage and fire rate, and its weapon's own effects, each naming its source; a tap bonus on a drone is listed as only working on the ship), then the **Whole Fleet** list, added up across every ship: weapon fleet perks, running meal boosts and Shop multipliers, journey stars, the pilot's coins and parts luck, and the region's coins. Buffs show a green up arrow, debuffs a red down arrow; it's built from the same numbers the game uses, so it always matches.
Named perks (`FINISHER`, `SURGE`, `SPARK`, `LOCK` and `NOVA` in balance.ts): Finisher, double damage once an asteroid or giant is down to a quarter of its health. Singularity Surge, each shot on a giant adds 1% damage, up to +50%, starting over with each giant ("Surge Max" floats up and is spoken when it's full). Time Spark, each shot on a giant has a 1 in 400 chance of adding 3 seconds to its timer, up to 3 times a giant for each Arc Thrower ("+3s" floats up and is spoken). Gravity Lock, a giant's weak spot holds still twice as long (16 seconds, or two thirds of its health), and each one adds the same again. Motherlode, Rare and better asteroids turn up 25% more often each. Comet Magnet, crystal comets come twice as often, each adding the same again. Refined Salvage, each dropped part has a 20% chance to be one rarity better, once that rarity is unlocked. A Prism Splitter's triple-damage hit is drawn as three bolts (pink, green and blue) with one damage number.
Overall damage below is against ordinary asteroids (damage, fire rate, the average crit and the Finisher together; x1 = a plain weapon):
- **Common.** Pulse Laser, steady starter: +15% fire rate, −10% damage (x1.04). Heavy Blaster, heavy hitter: +15% damage and +50% damage on taps, −10% fire rate (x1.04). Plasma Cutter, for steering onto the weak spot: double weak-spot bonus, −10% fire rate (x0.9, x1.08 on the weak spot). Ion Beam, giant hunter: +30% damage to giants, −15% to other asteroids (x0.85, x1.3 on giants). Mining Drill, coin farming: +20% coins per break, −15% damage (x0.85).
- **Rare.** Strobe Repeater, fast firing: +30% fire rate and a 10% chance of a double-damage hit, −20% damage (x1.14). Railgun, big hits and taps: +50% damage a shot and +20% damage to giants, −30% fire rate (x1.05, x1.26 on giants). Arc Thrower, rare-asteroid hunter: +25% damage to giants and Rare and better asteroids, +10% fire rate and Time Spark, −10% to Common asteroids (x0.99, x1.38 on rarer asteroids and giants). Salvage Ray, parts farming: double part drops, +15% coins per break and Refined Salvage, −15% damage (x0.85). Cryo Lance, slows the giant timer: 5 extra seconds against giants and +15% damage to giants, −10% damage to other asteroids (x0.9, x1.15 on giants).
- **Epic.** Nova Cannon, fast clearing: +15% damage, +40% damage on taps, −5% fire rate (x1.09), and leftover damage: what's left after a break lands on the next asteroid (up to 95% of its health, never breaking it outright), and damage past that pays +10% coins for each further asteroid's worth, up to +50% a Nova Cannon, so it keeps paying when asteroids are already coming as fast as they can. Graviton Lance, idle play: +30% offline earnings, +15% coins per break and Comet Magnet, −5% damage (x0.95). Prism Splitter, burst: 10% chance of a triple-damage hit and +15% fire rate, −5% damage (x1.31).
- **Legendary.** Quasar Driver, endgame giants: +50% damage to giants, 10 extra seconds against giants, +15% fire rate, +50% damage on taps, Gravity Lock and Singularity Surge (x1.15, x1.73 on giants before the Surge, up to x2.59 with it full). Starbreaker, endgame farming: +25% damage, +20% coins per break, +25% damage to giants and Rare and better asteroids, Motherlode, Comet Magnet and Finisher (x1.43, x1.79 on rarer asteroids and giants).
- Every weapon fires from an open, glowing muzzle: the Mining Drill is a hollow core-drill barrel with a toothed crown and its mining laser glowing inside, the Cryo Lance ends in a frosted bell ringed with ice crystals.
- The Strobe Repeater's picture: a slim copper gun with a long barrel and cooling rings, a drum of power cells underneath and a cyan glow at the muzzle.
- Older saves keep every weapon at the same rank and damage, as the first weapon of that rank's rarity (Pulse Laser, Railgun, Graviton Lance or Quasar Driver).
- Saves from when weapons merged keep the best copy of each weapon (equipped where it was); every other copy comes back as the parts that build that weapon.
- Auto-Equip Best picks the highest rank; among equal ranks, the weapon already equipped stays.

#### Fire methods
| Method | How it fires |
|---|---|
| Single Shot | one bolt per shot (every ship starts here) |
| Twin Shot | two bolts per shot, 1.5x damage in total |
| Triple Shot | three bolts in a fan, 2x damage in total |
| Eon Laser | an unbroken beam (gold, violet-blue or white-gold depending on the ship) that hits 20 times a second; total damage is 3x what the ship's bolts would do. The fastest damage in the game, top-tier premium only. |

Fire-rate bonuses from skins stack on top of the Fire Rate upgrade cap.

The guns on the ship's nose match the fire method: one cannon for Single Shot, two for Twin, three (middle one longest) for Triple, and a big gold-banded emitter with glowing coils and a gold lens for the Eon Laser. Bolts leave from the real barrels. Drones carry guns to match their fire method too: two for Twin Shot, three for Triple Shot, and a small gold emitter for the Eon Laser. Holding your finger down boosts every Eon Laser in the fleet, drones included; drones' beams are blue.

#### Ships
| Skin | Price | Damage | Fire rate | Fire method |
|---|---|---|---|---|
| Hauler | free | | | Single Shot |
| Patchwork | 1,000,000 coins | +5% | | Single Shot |
| Prospector | 5,000,000 coins | +10% | +5% | Single Shot |
| Redline | 75 | +15% | +5% | **Twin Shot** |
| Ironclad | 200 | +20% | +10% | Twin Shot |
| Comet | 500 | +25% | +10% | Twin Shot |
| Aurora | 750 | +30% | +15% | **Triple Shot** |
| Nebula Runner | 1,000 | +40% | +20% | Triple Shot |
| Tempest | 1,500 | +50% | +25% | Triple Shot |
| Solar Crown | 3,000 | +75% | +30% | **Eon Laser** |
| Void Monarch | 4,000 | +100% | +40% | Eon Laser |
| Celestine | 5,000 | +125% | +50% | Eon Laser |

#### Drone skins (one skin for all drones)
| Skin | Price | Damage | Fire rate |
|---|---|---|---|
| Scrap Drone | free | | |
| Tin Can | 1,000,000 coins | +5% | |
| Rotor | 5,000,000 coins | +5% | +5% |
| Scout | 75 | +15% | +5%, and Twin Shot |
| Hornet | 200 | +25% | +10%, and Twin Shot |
| Firefly | 500 | +35% | +10%, and Twin Shot |
| Starling | 750 | +50% | +15%, and Triple Shot |
| Wraith | 1,000 | +100% | +20%, and Triple Shot |
| Valkyrie | 1,500 | +125% | +25%, and Triple Shot |
| Seraph | 3,000 | +150% | +25%, and the Eon Laser |
| Eon Sentinel | 4,000 | +200% | +40%, and the Eon Laser |
| Halo Warden | 5,000 | +200% | +50%, and the Eon Laser |

#### Pilots
The pilot sits in the cockpit, visible on screen, and reacts to the game (cheers when a giant asteroid breaks, looks worried when time runs low). Every pilot you own also moves into the colony as a resident with their own requests and stories, except while flying the ship. The three villagers (Ela, Wallace and Nim) live there from the start, each with requests and five story chapters too.

| Pilot | Price | Coins bonus | Luck |
|---|---|---|---|
| Zib, the green alien (round lime head, big tilted almond eyes, freckles, curled antennae with glowing bulbs) | free | none | none (his cards say "No bonus") |
| Pip-9, a small repair robot | 1,000,000 coins | +5% | +3% |
| Barry, a space bear in goggles | 5,000,000 coins | +10% | +3% |
| Quill, a squid-like navigator | 100 | +15% | +8% |
| Mason, a grizzled human captain | 300 | +25% | +8% |
| Fenn, a fox salvager with a welding visor | 500 | +30% | +8% |
| Lumi, a glowing star spirit | 1,000 | +40% | +15% |
| Vex, a hotshot ace | 2,500 | +60% | +15% |
| The Navigator, an ancient being | 5,000 | +100% | +15% |

Luck (parts luck, shown to players as just "Luck") rises with the pilot's rarity. Common asteroids drop parts that much more often, Rare and rarer asteroids have that chance to drop a second part, and every part from a supply crate has that chance to come one rarity better. Kip's scout odds and the daily supplies are not affected.

Every skin and pilot is reachable with free Eon Crystals from side modes and daily logins; buying Eon Crystals only gets there sooner.

### Asteroid tiers
Most asteroids are ordinary, but now and then a richer one drifts in, so mining never feels like the same rock forever. Rarer tiers are tougher and pay far more, and each has its own look and arrival sound. Screen readers announce them ("An epic asteroid is drifting in!").

| Tier | Chance | From sector | Health | Coins | Look |
|---|---|---|---|---|---|
| Common | 88.5% (the rest, before rarer tiers unlock) | 1 | normal | normal | plain |
| Rare | 8% | 3 | x1.5 | x3 | blue veins and gems, blue glow, and a white four-pointed glint that keeps popping up at a new spot on the rock's upper half (every 3 seconds it spins open to a flare with thin light rays, then closes over 0.9 seconds; with reduced motion it doesn't spin; `GLINT` and `GLINT_EVERY` in render.ts) with a pale blue halo (`GLINT_TINTS`); no sweep |
| Epic | 2.5% | 10 | x2 | x10, plus an Epic Part | purple veins and gems, purple glow, the Rare glint with a lilac halo, every 1.5 seconds, and a band of light that sweeps diagonally across the rock every 3.2 seconds, taking 0.75 (a broad lilac glow with a bright white streak down its middle, so it shows on pale and dark rocks alike; `EPIC_SHEEN` in render.ts) |
| Legendary | 1% (1 in 100), at most one every 18 minutes | 25 | x3 | x50, plus a Legendary Part and 5 Eon Crystals that burst out and fly into the counter | gold veins, nuggets and sheen, embedded glowing Eon Crystals, pulsing gold aura, the Rare glint with a gold halo, every 1.9 seconds with a smaller one half a cycle later, the Epic sweep in gold (every 4.2 seconds, `LEGEND_SWEEP`), and a gentle gold gleam taking turns with it half a cycle later, taking 0.9 (softer and narrower than the sweep; `LEGEND_SHEEN`; both in render.ts), and sparkles drifting off it: little gold and white four-pointed stars with a soft glow that grow in, twinkle and shrink away (a burst of one to four on about 3 frames in 10, `SPARKS.chance` 0.315; about 1 in 8 fly in front of the rock, the rest come out from behind its edge; about a third as many in Eco Mode or with reduced effects, drifting at half speed with reduced motion; `SPARKS` in render.ts) |

Tiers only replace ordinary asteroids, never the giant one, and they count toward the sector's 10 like any other.

Damage cracks an asteroid open (`cracks.ts`): each rock has its own set of about eight jagged cracks, each starting near its middle and wandering outward in uneven bends, with a short splinter off its side and a small fork at its tip, opening one after another as its health drops. Every crack swells from a fine point where it starts, runs at an even width, and narrows to a soft point well inside the rock's edge, the growing end of a crack still spreading too; a crack too short to read is left out. Icy, metal, crystal, molten and void rocks show their core through the cracks: a glowing seam with a bright line down its middle, cyan-white in ice, white-hot yellow in metal, violet in crystal, red-orange in molten rock and cyan in void rock, glowing brighter as the rock weakens, the stretch where each crack is widest burning a little brighter from half health and light seeping round the rim past 80%, when sparks (or ice motes) drift up off the top. Rocky asteroids, golden giants and landmarks don't glow: their cracks are dark splits with a lit lower lip. The cracks are painted again only when damage passes each twelfth of the rock's health.

A broken asteroid bursts into rough, roundish chunks of its own rock (a ring of six round a middle one, eight round one for a giant), each a lumpy outline of 9 to 11 blunt corners inked only along its broken edges, flying straight out from where it sat, plus small chips and dust (`chunkOutline` in render.ts). A crystal rock's own crystals break off with the piece they grew on: each goes with the outer chunk nearest it, in the same place and at the same size, with its glow, so only the side that had crystals throws crystal-studded pieces and the rest come off as bare rock. No crystal is ever cut in half. Each chunk is painted once when the rock breaks (`bakeShard`) and only moved and turned after that.

### The late game (sector 1000 onwards)
Everything here lives in the late-game block at the end of balance.ts.

**Landmark giants.** Every 250th sector from 1000 to 2000 the giant is a named landmark with its own colour, a glowing aura, its name over the health bar and art of its own (shape and surface, not an ordinary rock). Each pays its Legendary Parts once per journey, on top of its usual coins, and its 250 Eon Crystals only the first time it is ever broken (the final one: on the first finish). On later journeys its arrival line and toast leave the crystals out. Health and timer are a normal giant's.

| Sector | Landmark | Look | Reward |
|---|---|---|---|
| 1000 | Old Titan | weathered ochre stone, banded and pitted with craters inside craters | 250 Eon Crystals, 25 Legendary Parts |
| 1250 | Ashen Crown | pale ash stone ringed by tall spires, pink embers in its cracks | same |
| 1500 | Starforge | dark indigo rock with a young star burning in its crater, gold veins spreading out | same |
| 1750 | Eclipse | a black disc with a streaming lavender corona and a thin edge of light | same |
| 2000 | Eternus Crystal | a six-sided cut stone of white marble, gold-inlaid bevels and a light at its centre | 250 Eon Crystals, 50 Legendary Parts |

**Golden giants.** From sector 1000, any other giant has a 5% chance to be golden: a folded nugget of polished gold flecked with white quartz, with a gold aura and "GOLDEN GIANT" over it. It pays 10x a giant's coins, plus 3 Legendary Parts and 25 Eon Crystals.

The golden giant and every landmark have their own art in `src/specials.ts`, and their own chip and dust colours when hit.

**Blitz.** When the fleet would break an asteroid within a tenth of a second, asteroids arrive and respawn faster: one every half second from break to break instead of the usual 0.9 (`BLITZ.cycle`), so an overpowered fleet races through sectors. Half a second is also the floor: however strong the fleet, asteroids never break faster than that, so sounds, effects and the frame rate hold steady. No sound effect ever overlaps itself: each one (shots, breaks and their reverb send, chimes, jingles, menu sounds) plays on its own channel, and starting it again fades the copy still playing out over 0.03 seconds first (`VOICE_FADE` in audio.ts). The colony's music and ambience layer as before.

**The edge.** Breaking the sector 2000 giant (Eternus Crystal) finishes the journey and, the first time, gives no skin for now. (The Horizon ship and the Farlight drone skin are kept in the files but hidden: `HIDDEN_SKINS` in balance.ts.) In the Hangar they show a lock and "Sector 2000" until then, and can't be bought or crafted.

**New Journey** (switched off for now: `JOURNEY.on` in balance.ts; no panel, no stars counted). From sector 500, the Journey panel at the top of the Profile screen offers a New Journey: back to sector 1 for Journey Stars. Reaching sector 500 for the first time pops a toast saying so.
- Stars earned: one per 100 sectors of the journey's furthest sector, plus 10 for breaking the final giant (5 at sector 500, 10 at 1000, 30 for a finished journey).
- Each star multiplies damage and coins by 10, up to 100 stars (x1e100). Prices counted in asteroid pays scale with it, so crates and seeds keep their place.
- Starts over: coins, Laser Power, Fire Rate and Cargo levels, the sector and the journey's furthest sector, and crate prices. Stays: Eon Crystals, weapons and their marks, parts, drones, skins, pilots, the colony, and everything opened by the furthest sector ever (regions, songs, crops). Landmark giants pay out again on every journey.
- The button needs two presses ("Tap again to start"). The panel also shows the stars so far and "Captain of the Edge" with how many times the final giant has been broken.
- Why it's worth it: with 30 stars a fleet that took about a week of play to finish runs sectors 1 to 2000 in a few hours, blitzing most of the way, and every journey pays the landmark parts again.

### Side modes (Eon Crystals)
- **Meteor Shower:** protect the station for 60 seconds.
- **Debris Run:** 60 seconds of fast salvage.
- Each can be played once every 4 hours. Both pay Eon Crystals.
- Daily Supplies (see below).
- Eon Crystals buy 30-minute 2x coin boosts, seeds and decorations.
- Every Eon Crystal reward is a multiple of 5, never 1 to 4 or any other odd amount: crystal comets 5, Legendary rocks 5, golden giants 25, landmarks 250, Daily Supplies 10 and 25, Ondra's ration 5, a resident's friendship gift 5, Collection Book stamps 5, 10 and 20, and the shop's packs. New rewards follow the same rule.
- Daily crystal limit (`CRYSTAL_DAY`): free crystals stay within 500 a local day, and nothing in the game says so. Daily Supplies and Ondra's ration always pay; the most they can pay in a day (25 plus two rations, 35) is kept back, leaving 465 for flying. Legendary asteroids always pay their 5 crystals but turn up at most once every 18 minutes (80 a day, 400 crystals; `legendaryPerDay`), the time of the last one kept in the save (`legendaryAt`); a Legendary roll that comes sooner, or when its 5 wouldn't fit, is an Epic asteroid instead. Giants stop turning golden, and crystal comets stop coming, once their crystals wouldn't fit (a comet's 5 are counted as it appears and given back if it's missed). Landmarks, stamps, friendship gifts and bought crystals don't count. The total lives in the save (`freeCrystals`) and starts over each local day.

### Crystal comets
From Solaris Supercluster outwards (the fifth region and every one past it, `COMETS.fromRegion`), now and then a small comet with an Eon Crystal for a head streaks across the upper part of the sky, trailing a cyan and violet glow, taking about 7 seconds to cross. Tap it to shatter it (a flash, flying crystal shards and sparkles, a glassy chime) for 5 Eon Crystals, which fly into the crystal counter. None come once the day's crystal limit is reached (see Side modes). A tap on the comet never fires a shot or steers. They come only while you're flying in one of those regions: at least 10 minutes of time watching them apart (6 an hour at most), about 3 to 4 an hour on average. Each Comet Magnet perk in the fleet (Graviton Lance, Starbreaker) makes that wait run one time faster again: one Magnet, twice as often; two, three times. Screen readers hear "A crystal comet is streaking past!" and get a "Catch the crystal comet" button while it's on screen.

### Daily Supplies
A seven-day calendar of rewards, one claim a day (days start at local midnight). It pops up the first time the game opens each day, after the Offline Earnings box, and lives in the Supply Depot's Rewards section too. Missing a whole day starts it over at day 1, and after day 7 it starts again at day 1. Kip's streak works the same way. Only days 5 and 7 give Eon Crystals. Each day's cell shows the day, an icon and the reward in full ("10 Common Parts", "22.7K" and a coin, "10 Eon Crystals", "2x Coins (30m)"); a row's cells share the height of the tallest, with shorter rewards centred in the spare room. Four days a row with day 7 across two cells; on narrow phones (380 pixels or less) three a row with day 7 across the bottom, so the text stays readable.

| Day | Reward |
|---|---|
| 1 | 50 asteroid pays of coins (what 50 ordinary asteroids pay in your best sector this run) |
| 2 | 10 parts of the rarity your supply crates hold (Common at first) |
| 3 | Double coins (+100%) for 30 minutes, like Glowcap Soup |
| 4 | 5 parts one rarity better than your crates (Rare at first) |
| 5 | 10 Eon Crystals |
| 6 | 3 parts two rarities better than your crates (Epic at first; never past Legendary) |
| 7 | 25 Eon Crystals |

### Offline earnings
- Earns at the current rate for up to 12 hours while the app is closed (free). Longer storage is sold in the store (see Purchases).
- The rate is what the fleet makes by itself on the current sector, with no taps, steering or meal boosts: ten asteroids, then the giant. If the fleet can't break the giant in time and giants are retried automatically, the lost timer counts against the rate, the same as in live play. The income shown on screen uses the same sum. Time away never moves the sector forward.
- Under a minute away is paid quietly with no box, at the same offline rate. The Offline Earnings box adds up every time away since the last Collect and shows the total time it covers. What it holds is kept in the save, so closing the app before tapping Collect brings the box back next time.
- Time away is counted from the latest moment the game has seen: setting the phone's clock ahead and back again pays nothing extra. Daily Supplies only count a later day, and Ondra's ration and Kip never wait longer than usual if the clock was once set ahead.
- On return, a box headed "Offline Earnings": "Your fleet earned 1.2M (coin) in 6 hours." Every amount of coins on screen (this box, daily supplies, crop prices, toasts like "+15K") is the number followed by a small coin, never the word "coins"; screen readers still hear "coins". Every coin, in menus and in play, is gold lit from the top left with a soft gloss near that edge. A coin or other symbol inside a sentence is sized to the text and centred on the letters at every text size.

## The Colony

**Unlocks at sector 10.** Until then the Colony button shows a lock and "Sector 10"; reaching sector 10 announces that the colony is open.

**Its own screen.** The Colony button switches the whole view from the asteroid field to the colony scene (the belt is hidden, not covered) with a warp: a starfield opens out of the button, rushes past with "Heading Home" (or "Back to Orbit"), and closes onto the other screen. "Back to Orbit" returns. Opening a colony building zooms and fades its screen in, and closing it plays that backwards. The fleet keeps mining in the background and the colony's top bar shows coins, Eon Crystals and the fleet's income. The settings gear sits in the top-left corner, in exactly the spot it has on the belt, beside the Colony title, and opens the same Settings. Mining sounds are muted while you're home.

**A swipeable panorama.** The colony is three screens wide; swipe left and right (or use the arrows either side of the district name, and the dots above "Back to Orbit") to move between districts. You arrive in the Greenhouse District. Each district's name appears as you reach it. The sky scrolls slower than the ground for depth. The Cantina, Greenhouse, Supply Depot and Docks carry glowing name signs (the Docks sign reads ARRIVED! while a ration shuttle is in), sized by `SIGN_SCALE` in colonyScene.ts.
- **Leisure District** (left): the Cantina with steam from its chimney and outdoor tables, residents' homes, and the plaza with its fountain and a bench. The string lights here are party colours (gold, coral, ice blue).
- **Greenhouse District** (middle, where you arrive): the big greenhouse dome, a gardening shed with a rake and a T-grip spade leaning on its corner and a watering can, a lily pond (ripples and glints on the open water stop at the lily pads) and flower beds (short-stemmed flowers in a fan of leaves, standing upright, the middle ones a little taller), under string lights in flower colours (leaf green, pink, pale yellow).
- **Trade District** (right): Ondra's Supply Depot with her stall and a stack of crates beside it (drawn straight on like everything else in the colony: framed plank fronts with a lit lid board, a diagonal brace and nails, the small one sitting on the big one), a notice board, a porter droid carrying a parts crate that rolls around its patch of grass (it pauses, glances about and blinks its antenna light), a porter's handcart carrying a tub heaped with ore and Eon Crystal shards, the Eon Mine it comes from, scenery only (a big rocky mound with crystals growing out of it, a timber-framed tunnel with a lantern, rails running out of the dark tunnel to a wooden buffer stop with a red plate, a small ore cart of crystals and rock that rolls out to the buffer, waits, and rolls back into the tunnel (wheels turning; `MINE_CART`), and two tracked miner droids, drawn live: one at the rock face working a loop (`MINER_WORK`): it rolls up to the rock, leans in and drills in three pushes, juddering, its drill spinning fast and sparks and crystal chips flying only while the bit bites, then backs off and glances back at the cart before going again, its headlamp flickering; one past the buffer with its lamp off and a pickaxe leaning on it, taking a break (`MINER_NAP`): it breathes, its head slowly sinks as it nods off with its eye shut to a line and little "z"s drifting up, then it jerks awake and looks about. With reduced motion the cart runs at half speed and the droids keep to small, slow moves. `MINE_SCALE` sets its size and `MINE_AT` its place, clear of the screen's right edge), warm work-light colours on the string lights (gold, warm white, amber; `LANTERN_HUES` in colonyScene.ts), and at the far edge the docks, where the fleet sets off for other regions of space.
Residents are three villagers who always live there (Ela the gardener in a straw sun hat and green overalls, Wallace the elderly mechanic with a grand grey moustache, welding goggles and an orange jumpsuit with a tool belt, and Nim, a small lilac travelling trader with feathered antennae, a teal poncho and a satchel; `VILLAGERS` in balance.ts), so there is always someone asking for crops, plus every pilot you own except the one flying the ship, who is away until you switch pilots. They each have a home stretch of the colony, so different people are found in different districts. Each walks around in their own colony outfit: Zib a starry hoodie, Pip-9 a repair chassis, Mason a captain's greatcoat, Quill a deep-sea diving suit, Barry a bomber jacket, Lumi a comet cloak, Vex a leather ace jacket, and the Navigator an astral mantle with a staff in hand. Each has their own build: Zib small and round-bellied, Pip-9 boxy, Mason stocky and broad, Barry big and bulky, Fenn and Vex long-legged and lean, Lumi small and slender, Quill on tentacles, the Navigator tall under the robe. Walking, a resident turns three-quarters towards where they're going and takes real strides: each foot plants and stays put while the body passes over it (steps are timed to the distance walked), the heel lifts before the toe pushes off, knees bend, the body rises over each step, and the arms swing opposite the legs. The far leg and arm are shaded and drawn behind the body. Stopping, they turn back to face you. Residents on the far side of the path are drawn first, so whoever walks nearer passes in front. Screen readers get the arrows as "Go left/right to the ..." buttons, the district name and description on arrival, a list of people and places, and a "What's happening" feed of what residents nearby say.
- **How residents move** (`WALK` and `MOTION` in `residents.ts`): walking, the upper body leans into the step and rocks over each foot, the head nods a beat behind, arms swing opposite the legs with a bent elbow, and the body rises over each planted foot. Standing, everyone breathes (the chest rises every 2.9 seconds), sways slowly from foot to foot and tilts their head now and then, each on their own timing. Reduce Motion keeps them still.

**Ondra's crystal ration.** Ondra, the colony's quartermaster, hands out 5 Eon Crystals every 12 hours of real time. A glowing marker appears over her when a ration is ready; tapping her opens the Supply Depot at its Rewards section, with the Claim button (a crystal, then Claim; Kip's matches it at the same size with the part he found, drawn in its rarity's colours, or a clock while he's out) or a countdown to the next ration. When a ration is ready, Ondra's supply shuttle, a cargo lander, comes down onto the dock pad in the Trade District. It is a sealed cargo capsule (a cone with a domed top, scorched from re-entry, a heat-shield band, a cargo door with a bolted porthole showing glowing crystals, a docking probe and a folded antenna dish) on a gold-foil descent stage with two tanks and a vent panel, four shock-absorbing legs with footpads, a main engine and two angled retro thrusters (`src/shuttleArt.ts`). Its flames are drawn live: they flicker, burn at full power lifting off, ease down as it nears the pad, and go out once it stands (steady, without flicker, with reduced motion); its red and green nav lights glow while it flies and blink while it waits. It stands with its footpads on the middle of the pad once down (`LANDER_SCALE` in colonyScene.ts sets its size, 0.414 of its drawn size; Ondra's stall counter casts a shadow on the grass beside it) and the dock sign, hanging centred on a beacon mast just left of the pad (clear of the shuttle), switches from "DOCKS" to a green "ARRIVED!"; tapping the shuttle collects the crystals on the spot and it lifts off again. A shipment that comes in while you're watching descends and lands. Screen readers get a "Collect Ondra's shipment at the docks" button while one waits. Epic asteroids (from sector 10) drop 5 Eon Crystals and Legendary ones (from sector 25) drop 20; this ration is the first steady source of Eon Crystals: 10 a day at most, so they stay precious. The Colony button shows a glowing dot when something new is waiting in the colony (see Colony button dot).

### Stations
Tapping a station opens its own screen.
- **Greenhouse:** the garden (see Greenhouse below).
- **Supply Depot:** top to bottom, Rewards (daily supplies, then cards titled "Ondra, The Quartermaster" for her crystal ration and "Kip, The Parts Scout"), the trading post where harvested plants sell for coins, and a special offer of crafting parts for crops, with prices and the offer changing every few hours.
- **Cantina:** residents sit at tables: the three villagers first, then your pilots (the one flying the ship isn't among them). Each one has a request (bring some crops) that earns a gift of crafting parts and raises friendship, and the cook turns crops into meals that give the fleet a timed boost.
- **Docks:** where Ondra's supply shuttle lands with a crystal ration (see Ondra's crystal ration). Regions of space are reached from Regions in the side menu, not from here.
- Every popup ignores taps for its first 0.45 seconds, so a quick double tap on whatever opened it can't also press a button inside (Travel in Regions, say). Keyboard and screen reader presses are never held back.

### Parts and crafting
Weapons, ships and drones are crafted from **parts** instead of being found outright.
- Items use parts of their rarity: Common Parts, Rare Parts, Epic Parts, Legendary Parts.
- A weapon takes 10 parts (Common), 50 (Rare), 100 (Epic) or 200 (Legendary). A ship takes 50, 250, 500 or 1,000. A drone takes 25, 125, 250 or 500.
- A weapon is built at Mk I, once its rarity is unlocked. Building one you already own isn't possible; a copy from anywhere else keeps the higher mark and gives back the parts that build it.
- Ships and drones can be crafted from parts in the Hangar, or bought with crystals as before.
- Parts come from supply crates (2 to 3 parts of the rarity your progress has reached, sometimes one or two rarities better), asteroid drops, the trading post's parts offer (3 parts one rarity better than crates, Epic at most), Kip the scout and the Shop.
- Each broken asteroid drops parts of its own rarity: Rare, Epic and Legendary asteroids always drop one (a Legendary asteroid always a Legendary Part, and so on), Common asteroids a Common Part 1 in 20. Luck is the chance of a second part from a rarer asteroid and makes Common drops more likely; the Salvage Ray doubles whatever drops.
- Rarer parts only turn up by chance once you've gone far enough: Rare Parts from sector 10, Epic from 25, Legendary from 50 (the furthest sector reached; `PARTS.findFrom`). This covers supply crates, Kip's scout and luck (asteroid drops follow the asteroid's own rarity instead); a rarer roll before then comes out as the best rarity already open. Parts bought, traded for or given as daily supplies aren't limited.
- **Kip, The Parts Scout** (Supply Depot, Rewards; a young aviator in a leather flight cap and goggles) finds one part every 8 hours; the part is picked when he gets back ("Kip found a Rare Part!") and waits for you to claim it. Base odds: Common 60%, Rare 28%, Epic 10%, Legendary 2%. Each day in a row you claim moves them towards the rarer parts (Common -4, Rare +2, Epic +1.5, Legendary +0.5 points a day), up to a 7-day streak: Common 36%, Rare 40%, Epic 19%, Legendary 5%. Missing a day starts the streak again. The Colony button's dot covers Kip too.

### Feel
A busy little space village. Residents walk between buildings, chat in pairs, eat at the cantina, tend plants, fix things and wave at you. Small events: a cargo ship docks, a kid chases a floating space jellyfish, sparks fly at the workshop. Soft ambient music. Nothing to fail. A small counter shows coins coming in from the fleet.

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
- **Requests:** "Could you spare 3 Starblooms?" Reward: coins, Eon Crystals or seeds.
- **Trades:** a merchant offers a rare seed for coins.
- **Stories:** a short tale that unlocks part of that resident's backstory.
- **Gifts:** from residents you've helped often.

Every prompt can be accepted, declined or saved for later. Ignoring one costs nothing.

### Friendship
Helping a resident raises their friendship level, unlocking more of their story and a small permanent bonus at the top level (for example, Pip at max gives +5% fire rate).

Built now: every resident has a five-chapter story, one chapter per friendship star. Each star says "has a new story for you", and the resident's card in the Cantina gets a Stories drawer (marked New! until opened) with every chapter told so far. Friendship shows as a row of five chunky drawn stars, gold when earned and pale when not; the Stories drawer sits under the row, below the Give button.

### Greenhouse
Built now:
- 3 pots to start, up to 15 in sets of three, so the three-across grid always fills whole rows. Seeds cost coins (priced in "asteroid pays": what one ordinary asteroid in your best sector pays, with the price bonus, so crops are worth growing at every stage).
- Crops: Starbloom (10 minutes, from sector 10), Ember Fern (30 minutes, sector 10), Moonmelon (1 hour, sector 20), Glowcap (3 hours, sector 35), Void Orchid (6 hours, sector 50).
- Crop art (`cropArt.ts`): each crop grows the way its kind does, smaller while young and budding past halfway. A watered pot's soil is dark and damp and a thirsty one's pale and dry, with nothing else on it, so no plant sits on a stone. A thirsty plant stands just as it would watered but looks washed out, with most of its colour drained and a slight fade (`THIRSTY` in cropArt.ts), until it is watered. Starbloom rises on a curving stem with thinner curved branches flowing out of it as one piece (no seam where they meet), topped once ripe by one big star flower with little green leaves sprouting from the notches between its points; every branch tip holds a closed bud shaped like a soft five-point star with fold lines, sitting in a cup of five small green sepals that hide its base, small and green while growing, plumper and pink from budding on, ripe included. Ember Fern has four fronds arching apart, packed with broad leaflets in a dense feather pattern; each leaflet has a vein and a shaded lower half, leaflets darken towards the stalk, and the two low fronds sit deeper in shadow behind the tall ones, with curled tips that open outward and sit in front of every leaflet, and a leafy upright frond in the middle, embers drifting up when ripe; the upright middle frond is crowned with three smooth flame-shaped leaves joined at a rounded base as one shape, and that flame bud on its own, with embers rising from it, is the crop's icon. Moonmelon is a low vine of broad leaves and curly tendrils; its melon sits heavy and low on the soil in the middle of the pot, in front of the centre leaf, its round bottom just behind the rim, with a soft shadow under it; its melon is pale blue with curved stripes, soft craters and a crescent-moon shine, green and small before it ripens. Glowcap comes straight out of the soil as a tiny button, then a bigger one, then a young glowcap (a smaller version of the ripe one, no spores yet), then one big tilted cap with gills under it, the stem in front of them as one piece, a baby mushroom at its foot and drifting spores (the crop icon leaves the baby out). Void Orchid grows glossy leaves, then a plum stem rising from the middle of the pot in a gentle backwards S whose top curves in to the main bloom over the middle of the pot, entering between its bottom and bottom-right petals, with two smaller blooms facing upward on short stalks that curve up out of the stem (one low on the left, one on the right); until it ripens a closed violet-to-pink orchid bud sits at the top of the stem and at the end of each side stalk, each with four small speckled petals fanning out behind its base; its petals run from deep indigo to pink, with a starfield on the back ones, a gold heart and three faint coloured arcs that circle behind and drift in and out. Its blooms are drawn a little larger than the stem would suggest, so the ripe plant reads at pot size. Two smaller leaves cross in front of the stem's foot. On every plant, side branches and stalks are thinner than their main stem and join it as one piece: every outline is drawn before any fill, so there is no seam where they meet. The particles move while a ripe plant's pot or its seed card is on screen: the Starbloom's glints twinkle, each on its own beat, the Void Orchid's arcs drift and its sparkles twinkle, the Ember Fern's embers rise, sway and flicker, and the Glowcap's spores float up and fade. All of it holds still with reduced motion.
- A plant is thirsty when planted and again halfway. Each watering takes 10% off its growing time and adds a crop: 2 crops unwatered, up to 4. Neglect never kills it. "Water All" and "Harvest All".
- Plants grow in real time, including while the app is closed.

Supply Depot trading post: every crop sells for coins at a price that swings between x0.7 and x1.4 every 4 hours (marked good, usual or low). One special offer per 4 hours, taken once: some crops for 3 crafting parts one rarity better than a supply crate's usual (Epic at most). The trading post never pays Eon Crystals.

Cantina: each resident (every pilot you own) asks for 3 to 6 of one crop and gives 2 crafting parts of your crates' usual rarity in thanks (`HOMESTEAD.requestGiftParts`). Requests pay no coins: selling crops for coins happens only at the Supply Depot. Filling a request adds a friendship star (up to 5) and the resident asks again 30 minutes later; reaching 5 stars gives a one-time gift of 5 Eon Crystals. The kitchen cooks meals from crops: Ember Stew (+25% fire rate), Moonmelon Pie (+50% damage), Glowcap Soup (+100% coins), 30 minutes each, stacking up to 2 hours; a meal whose boost is already at 2 hours shows Full and can't be cooked until it runs lower. Running boosts show under the income on the Belt. Offline earnings don't count boosts.

Greenhouse upgrades (kept forever), shown in this order. Coin prices are counted in asteroid pays at the furthest sector ever reached.

| Upgrade | Levels | Price | Effect |
|---|---|---|---|
| More Pots | 4 | pots 4 to 6: 400 pays; 7 to 9: 2,000 pays; 10 to 12: 150 Eon Crystals; 13 to 15: 400 Eon Crystals | three more pots each, up to 15. Saves that bought pots one at a time round up to the next set of three, keeping every plant |
| Rich Soil | 3 | 50, 200, 500 Eon Crystals | one more crop from every harvest per level |
| Sprinklers | 1 | 250 Eon Crystals | every plant gets both its waterings as soon as it's planted |

Collection Book: every crop with how many you have ever grown, and three stamps each: Bronze at 10 grown (+5 Eon Crystals), Silver at 100 (+10) and Gold at 500 (+20), awarded at harvest. Each stamp shows its letter in a circle of its medal colour: faded until earned, then full colour, tilted and stamped on. Crops you haven't grown show as "Not Grown Yet · Plant One Above" (or "Unknown Crop" and "Unlocks at Sector N" before their sector).

Planned:
- Alien seeds grow in real time, 10 minutes to 12 hours.
- Plants sometimes want water, mist or light. Care speeds growth and improves the harvest. Neglect never kills a plant; it just grows slower.
- Harvests give coins, the odd Eon Crystal, or a short fleet boost. Examples: Ember Fern (+25% fire rate for 30 minutes), Starbloom (coins), Void Orchid (rare, small chance of a weapon crate).
- Seeds come from crates, side modes and rare asteroid drops.
- "Water All" and "Harvest All" buttons.
- Decorations: lights, pots, furniture.

### Colony button dot
A blue dot on the Colony button marks a reward that became ready since the last visit: Ondra's ration, Kip's part or the daily supplies. Opening the colony clears it, whether or not they're claimed; it comes back when the next one becomes ready. The button's spoken label always lists what's ready.

## Tutorial
On the very first start a short tutorial runs (`tutorial.ts`): speech bubbles with a pulsing gold ring on the thing they mean (or an outline round it, for a card; both pulse evenly from their centre), each waiting for the player to do it. Every bubble is one or two short sentences.
1. **Welcome**: "Welcome to the belt, Commander! Your fleet mines asteroids for coins, even while you're away." "Let's Go".
2. **Tap to fire**: "Tap anywhere to fire extra shots." No ring, since anywhere works: the bubble sits over the upgrade cards (not needed yet) so the scene stays clear, a tap on the bubble fires too, and five pips fill in gold as the 5 taps land (or the Fire button).
3. **Buy an upgrade**: "Coins buy upgrades. Tap Laser to hit harder." Once a single level is affordable, the buy amount switches to x1 (so the card shows a price the player can pay) and a pulsing gold outline goes round the Laser card, passing behind its round icon (the bubble sits above the icon); any purchase finishes it.
4. **Steer**: the ring marks where to drag the ship to line up under the weak spot (hits there do 25% more damage); lined up for 0.6 seconds finishes it, after the bubble has been up at least 2.5 seconds. Screen readers are told to use the "Line up on the weak spot" button.
5. **The Hangar**: "Open the menu and tap Hangar to gear up your fleet." An outline sits on the menu tab, then on the Hangar button once the menu is out; opening the Hangar finishes it.
6. **Hangar tour**, four bubbles inside the Hangar, each outlining what it describes and scrolling it into view, with "Next" ("Got It" on the last):
   - **Ship**: better ships hit harder, and the best ones change how you fire.
   - **Weapon**: your weapon sets your damage; tap it to see them all, then build and upgrade them up to Mk X.
   - **Supplies**: parts build and upgrade weapons, each rarity its own; Supply Crates and asteroids give them.
   - **Drones tab**: drones fly beside your ship with a weapon of their own; unlock them there with coins.
   A tour bubble waits while the Hangar is on another tab, and closing the Hangar ends the tour.
7. **Send-off**, once the Hangar is closed: "You're all set, Commander! Break asteroids, reach new sectors and grow your fleet." "Let's Mine", or it goes after 12 seconds.

Steps 1 to 6 have "Skip Tutorial", which ends the run at once. Each bubble is spoken as it appears. Bubbles wait while a dialog is open or the player is in the colony (the tour's wait for anything over the Hangar), and the daily supplies wait until the tutorial is over. A save that never had the tour or the Hangar pop-up gets the tour the first time it opens the Hangar; a player who skipped gets the Hangar pop-up instead. A bubble already up when the tour starts (the first giant's) comes back after it. Later, players who came through the tutorial get one bubble at their first giant (break it before the timer runs out) and one when a giant first gets away (buy upgrades, it comes back). Saves whose seen list already holds "intro" (they had the welcome pop-up) skip the opening run; Start Over runs it again.

## First-time pop-ups
A short pop-up (an icon, a title, a few lines and "Got it") explains things the first time they come up, once per save:
- **The Hangar** (ships, weapons and parts, drones; only for players who skipped the tutorial's Hangar tour) and **the Shop**, the first time each opens.
- **The Colony Is Open!** on reaching sector 10, and **Welcome Home** on the first visit.
- **The Greenhouse**, **Supply Depot**, **Cantina** and **Docks**, the first time each opens.
- **New Region Open** on reaching sector 50 (each later region announces itself with a toast and a spoken line).

The fleet's sounds and vibrations (shots, breaks, giants, part drops) stay quiet while you're in the colony; its music and ambience play instead.

Pop-ups wait for the Offline Earnings box and daily supplies, and daily supplies wait for them. A pop-up about a menu shows over that menu.

## Menu explainers
Menus explain themselves with a row of colourful fact tiles instead of a paragraph: each tile has a round icon badge in its own colour, a bold keyword and a few words (facts.ts). On a narrow screen with big text they stack as full-width rows, badge on the left. Screen readers hear them as a labelled list.
- **Pilots:** Coins (earn more from every rock), Luck (more parts, and rarer ones), Colony (the rest live there).
- **Drones:** Wingman (fires beside your ship), +100% Damage (with a weapon as good as the ship's).
- **Greenhouse:** numbered steps: 1 Plant (pick a seed), 2 Water (grows faster, gives more), 3 Harvest (sell, cook or trade them). Under them, Water All and Harvest All sit side by side, each half the width, their labels on one line. Every pot button (Harvest, Water) is the same width, inset from the card's edges, its label shrinking on a narrow phone so it keeps its padding. Pot cards keep their name and status inside the card: the status wraps and the name shrinks a little on a narrow phone, never splitting a word. A seed that can't be planted says why under its description: All Pots Full, or Need (the shortfall) More. Each seed's description names the meals it goes into. The Collection Book shows its stamps as Bronze, Silver and Gold tiles.
- **Cantina:** Bring Crops, Get Gifts (crafting parts and stories), Make Friends (5 stars: +5 crystals).
- **Regions:** Unlock (reach the sector shown), Further Out (more coins and luck), Any Time (your sector stays the same).
- **New Journey:** a red Starts Over tile beside a green You Keep tile.

Other explainer text stays to one short sentence; the settings descriptions are a single short line each.

## Regions of space

- Reaching a region's sector (the furthest ever counts) opens it, seven in all: The Belt (from the start), Ember Reach (sector 50), Frostveil Expanse (100), Verdant Drift (200), Solaris Supercluster (300), Void Rift (400) and Eon Core (500). The sectors live in `REGION_UNLOCK` in balance.ts. Reaching each one pops a toast and says it out loud; the first also shows a tip pointing to Regions in the menu.
- Regions in the side menu (locked with "Sector 50" until Ember Reach opens) opens the list of every region with a small picture, what it's like and its bonus. Open ones have a Travel button, the current one has a flat yellow You Are Here tag, and locked ones say Unlocks at Sector N. On narrow phones (380 pixels or less) the button or tag sits under the picture and text. Each picture shows the region's sky, landmark, a couple of its nebula clouds, stars and one of its planets. Travelling closes the colony with the warp transition ("Warping to Verdant Drift") and drops the fleet into the new region's sky.
- Regions are scenery plus a bonus: sectors, asteroids and giants carry on exactly the same whichever region you fly in. Each region further out adds +25% to all coins (so +75% at Verdant Drift, +100% at Solaris Supercluster and +125% at Void Rift; Eon Core is the exception at +250%). Luck is set per region: Ember Reach +2.5%, Frostveil Expanse +5%, Verdant Drift +7.5%, Solaris Supercluster +10%, Void Rift +15% and Eon Core +25%. From Solaris Supercluster outwards, crystal comets also fly past (see Crystal comets); the Regions cards list them with the bonus. The bonus is the region you're flying in, not the furthest one opened. The coin steps live in `REGION_STEP` in balance.ts, `REGION_CREDITS` sets a region's coin bonus by hand, and `REGION_LUCK` holds each region's luck.
- Ondra's cargo lander also crosses the sky now and then in every region: small, a little faded, leaning into its flight with its engines flickering and nav lights lit, and a gentle bob, from either side, about every 100 to 200 seconds (the first about 45 seconds in) and 9 seconds to cross; never with reduced motion (`FLYBY` in render.ts).
- Each region has its own sky colours, nebula clouds, planets (with their own ring colours, always solid, never see-through), twinkle colour, and one landmark painted into the sky: Ember Reach's dim red giant and floating embers, Frostveil's huge pale moon (solid) and snow glints, Verdant Drift's auroras (three green and blue bands drawn live, swaying and rippling with a soft light drifting along them, `AURORA_FLOW`, a wave about every 11 seconds, quicker and wider than the Eon Core's filaments), Solaris Supercluster's blazing star with rays and gold dust (the rays start inside the sun's face and fade out towards their tips; they are spaced, sized and started unevenly, the whole crown turns around the sun's centre (a full turn about every 45 seconds), each ray rocks a little to and fro and stretches and retracts by up to 30% on its own beat of 2.5 to 5.5 seconds, so the star seems to radiate; held still in Eco Mode, at half speed with reduced motion, `SUN_RAYS` in regionArt.ts), Void Rift's event horizon (a black shadow inside a thin, blazing photon ring, the far side of its hot disc bent into a glowing collar around it and the near side crossing in front as a thin band, brighter on the left; no stars shine through it), and, in Eon Core (the last region, made to feel the grandest), a great spiral galaxy that turns behind everything: two full arms of thousands of gold, cyan, lilac and white stars with dark dust lanes, pink star-forming knots, blue clusters and tiny cyan crystal sparkles, around a bright golden barred core. The core turns faster than the arms (a full turn of the arms takes about 2 minutes 20 seconds, the core about 70 seconds), so they seem to wind. The turn never stops: it keeps going in Eco Mode and runs at three-quarter speed with reduced motion. Its heart breathes on an 8-second beat under a slowly turning cross of light (`GALAXY` in regionArt.ts; the breathing and the cross are held still in Eco Mode and run at half speed with reduced motion). Around it the Eon Core sky has teal, magenta and gold nebula washes, three faint filaments (blue, purple and gold) that slowly ripple like silk in a current, each with a soft band of brighter light travelling along it (`RIBBON_FLOW`), prismatic beams of light fanning out from the galaxy's heart, seven small distant galaxies, and a dense field of stars in many colours with nine bright ones carrying crossed light spikes that gleam, each on its own beat of about 3.5 to 5.5 seconds, the glow swelling and the spikes stretching as it brightens (`FLARE`; the ripples and gleams hold still in Eco Mode). Once in every 15 minutes there (at a random moment, never in the first minute of the stretch, and a random spot in the upper sky clear of the galaxy's heart), a far-off star goes supernova over 9 seconds: a blinding flare with long light spikes, a cyan shell racing outwards and fading, and a pink afterglow that spreads and dies away (`SUPERNOVA` in regionArt.ts; not in Eco Mode, every 30 minutes at half speed with reduced motion). Each region past the Belt also has its own small details drifting over the sky: snowflakes and ice motes falling through Frostveil, embers rising in Ember Reach, glowing spores floating in Verdant Drift, sparkling gold dust in Solaris Supercluster, sparks spiralling into Void Rift's black hole and twinkling cyan and gold crystal glints in Eon Core. They slow with the background in reduced motion (no flicker or sway) and Eco Mode keeps half of them. The art lives in `src/regionArt.ts` and the drifting details in `src/motes.ts`.

## Colony Shield and raids (online, no live connection)

### Your shield
The colony's forcefield has three upgrade tracks, each bought with coins and levelled separately.

| Track | Each level gives | Every 10 levels |
|---|---|---|
| **Greenhouse** | +2% plant growth speed and +2% harvest value | a free set of three greenhouse pots (up to the 15 cap) |
| **Civilization** | +2% pay from trades and gifts, and residents come to you more often (visit gap shrinks from 30 minutes towards a floor of 10) | one extra house slot |
| **Fortitude** | more shield strength against raids | none |

- Greenhouse and Civilization buff the colony only, never the ships or drones.
- Fortitude does nothing outside raids. It only decides how hard your forcefield is to break.
- The forcefield is visible over the colony: a tinted blue honeycomb canopy (its lines kept soft so the stars and planet show through), soft beams of light rising from its base, and a glowing rim at the horizon and a slow shimmer. It looks strong normally and only turns faint and washed-out while it is broken after a raid.

### Raiding
- An "Outposts" screen lists five other colonies at a similar point in the game (by furthest sector), refreshed a few times a day. Each entry reads: colony name, Fortitude level, and what a win pays.
- A raid is a 60-second attack, played on your own phone against a saved copy of their forcefield, whose strength comes from their Fortitude. Your fleet's damage, weapons and skins count. Break the forcefield before time runs out to win.
- A win pays coins and a few Eon Crystals.

### Being raided
- If your forcefield is broken, your Greenhouse and Civilization buffs drop by 5% of their value. Fortitude is never reduced. That loss is capped at 15% a day, and it heals on its own over 24 hours. A cheap repair heals it straight away.
- After being raided, your colony is protected for 8 hours. One player can raid the same colony at most once a day.
- No track ever drops a level and you never lose coins, Eon Crystals, weapons or skins.
- Next time you open the game you see who raided you, with a "Raid back" button.

### How it works without a game server
Nothing happens live and players never connect to each other. Each phone uploads a small snapshot of its colony (name, Fortitude, furthest sector) and fetches a few others. A raid result is a short message: "this colony was broken." The victim's phone picks it up next time it opens. That needs a small online database, nothing more. A managed service runs it with no machine to keep running, for example Cloudflare (free tier) or Google Firebase (free tier). The game checks results for cheating with simple limits (raids per day, damage no higher than the raider's saved stats allow).

## Leaderboards

The **Profile** button (under Shop on the Belt) opens the Profile screen: Account, Your Stats, then Leaderboards. Forms are part of the page, never pop-ups.
- **Account.** Sign In (username and password, with Forgot Your Password? and New Here? Create an Account), Create Account (username: 3 to 16 letters, numbers, spaces or underscores, unique ignoring capitals; rude or staff-sounding names are refused, including ones spelled with digits or stretched letters; password of at least 8 characters; email optional), and the reset forms. Making an account shows a recovery code once (12 letters and digits in groups of four, on one line, with Copy and I've Saved It). Forgot Your Password? emails a 6-digit code that lasts 15 minutes, or the player uses the recovery code; either sets a new password, signs out every other device, and a used recovery code is replaced by a new one shown once. Signed in: the name, Sign Out, and Add an Email for Password Resets (folded away until tapped; needs the password). Accounts made before passwords existed are asked to set one.
- **Delete Account** sits at the foot of the Account section while signed in, under a dashed line, with a note that it removes the name, password, email and scores from the leaderboards and keeps the game on the phone. The first tap turns it into "Tap Again to Delete Your Account" for 5 seconds (read aloud with what goes and that it can't be undone); the second deletes the account on the server (the `delete` action: the player, every sign-in and every score) and signs out. Both stores require in-app account deletion.
- Signing in hands the phone a secret key, kept with the save, so it can post scores under the name; each device has its own. Scores post when the screen is opened, every 5 minutes while playing, and when the game goes into the background. Only a better score replaces an older one. Saves changed with the developer panel never post.
- **Your Stats.** Playtime (time with the game on screen, in orbit or at the colony), Power Level (the whole fleet's damage a second), Furthest Sector, Coins Earned, Strongest Weapon and Crops Harvested, then, when signed in, your placing on each leaderboard ("#3 of 12" or Not ranked yet).
- **Leaderboards.** Four tabs: Furthest sector, Coins earned, Strongest weapon (its rank) and Crops harvested. Each shows the top 50 and, if you're outside them, your own place. Anyone can look; posting needs an account.
- No account or password. Joining hands the phone a secret key, kept with the save, so only that phone can post scores under the name. Starting a new game keeps the name.
- Scores post when the board is opened, every 5 minutes while playing, and when the game goes into the background. Only a better score replaces an older one. Saves changed with the developer panel never post.
- Offline, the boards say they couldn't load and offer Try Again; the game itself doesn't need them.
- The server is one PHP file on cruelwinter.org (`server/orbit-api/index.php`, published with `scripts/deploy-api.sh`) and an SQLite database beside it that the web can't read. It caps joins at 5 new names an hour from one address and scores at one post every 20 seconds per player. Passwords and codes are stored only as hashes. Wrong passwords are limited (10 per account and 30 per address every 15 minutes), as are reset emails (3 per account and 10 per address an hour) and wrong codes (10 an hour). Reset emails go out from no-reply@cruelwinter.org through the site's own mail settings.

## Money

Ads and purchases. The only ad that shows by itself is a banner at the bottom of the screen (No Ads removes it). Every other ad is one the player chooses to watch.

### Banner ad
- A strip 50 tall (`BANNER.height` in src/ads.ts, plus the phone's home bar inset) along the bottom of the orbit screen. The play screen ends above it, so the upgrade cards, buy picker, ship and everything else sit clear of it, and the banner sits over the home bar inset, so the cards need no inset of their own.
- On phones 760 tall or less, the upgrade cards get slimmer while the banner is on (smaller icon, value and padding) to give the play area back some room. Taller phones keep the full cards.
- It steps aside while a menu or pop-up is open (the space stays reserved behind it, so nothing jumps when the menu closes) and while in the Colony, which gets the whole screen. It waits for the start screen to go.
- Bought No Ads: the banner goes and the play screen takes the whole height again.
- In the Android and iPhone apps the banner is AdMob's adaptive banner, the full width of the screen, drawn over the reserved strip, which takes the banner's real height once it loads (about 50 to 65 points on a phone); it is put up the first time it's wanted, then hidden and brought back. In a web browser, where AdMob can't run, a plain "Test Ad" strip stands in (`LIVE` in ads.ts). While `TESTING` in ads.ts is on (it is until the store release), the apps play Google's sample ads in place of the game's own ad units: always available, never paid and safe to tap. The game's AdMob ids are in `ADMOB` in ads.ts, and the app ids also in AndroidManifest.xml and the iPhone Info.plist. On first start AdMob shows Google's consent form where the law needs one (set up in the AdMob console under Privacy & messaging).

### Without a connection
Everything that needs the internet (rewarded ads, purchases, Restore Purchases, and signing in and the leaderboards on the Profile screen) checks for a connection first (`src/net.ts`). Offline, or when one fails, a small pop-up explains in plain words: a crossed-out signal icon, a title, one line and OK, with a gold Try Again on top when retrying makes sense. Focus lands on Try Again (or OK), and the words are spoken too.
- **You're Offline:** "(Watching an ad / Buying from the Shop / Restoring purchases / Your account) needs an internet connection. Connect to Wi-Fi or mobile data and try again." Try Again checks again and carries on if the connection is back (an ad plays, a confirmed purchase goes straight through without a second confirm tap).
- **No Ad Right Now** (none could load, with Try Again), **Ad Closed Early** (no reward, OK only), **Purchase Didn't Go Through** ("You weren't charged", with Try Again), **Couldn't Reach the Store** (restore failed, with Try Again).
- The Profile screen shows a pink line at the top while offline ("You're offline. Your stats are below; signing in and the leaderboards need a connection."), coming and going with the connection; the boards themselves say they couldn't load and offer Try Again.
- Going offline mid-game shows a "You're offline" toast (spoken with what still works), and "Back online" when it returns. Everything else in the game works offline.

### Rewarded ads (optional, the player chooses to watch)
- **Double offline earnings** (built): the Offline Earnings box offers a gold button showing a video play badge and a coin wearing a tilted red "x2" sticker (read aloud as "Watch an ad to double your coins") above Collect. Watching to the end collects twice what the fleet earned; an ad that doesn't finish doubles nothing and Collect still works (see Without a connection for the pop-ups). In the apps the ad is an AdMob rewarded video, loaded ahead so it plays straight away; it counts as watched once AdMob grants the reward. In a web browser a 3-second "Test Ad" plays in its place.

### Purchases
The **Shop** (Shop button on the Belt) runs, top to bottom: Starter Pack (while it's on offer), Multipliers, Parts, Storage and Ads, Eon Crystals, then Restore Purchases.

**Multipliers** are bought with Eon Crystals, not money, as a steady way to spend them (`MULTIPLIERS` in balance.ts):

| Multiplier | Price | Each buy |
|---|---|---|
| 2x Coins | 30 Eon Crystals | 30 minutes |
| 2x Damage | 40 Eon Crystals | 30 minutes |
| 1.5x Fire Rate | 50 Eon Crystals | 30 minutes |

- Time adds up with each buy, up to 6 hours banked per multiplier (`MULTIPLIER_MAX_HOURS`); at the limit the button reads Full.
- A multiplier and a meal boost of the same kind never stack: whichever is stronger counts (so fire rate never passes 1.5x). Time bought while an equal or stronger boost of the same kind is running, like the daily reward's 2x Coins, starts when that one ends, so none is wasted.
- The timers run in real time, like meal boosts, and offline earnings leave boosts out.
- Each card shows the upgrade's icon on a round badge with the multiplier on a tilted red sticker (inside the picture's own box), what it does, "Running: 25m left" in green while it runs (ticking while the Shop is open) or "Adds 30 minutes", and the crystal price (crystal and number centred on the button). Buying takes a confirming second tap; with too few crystals it says how many more are needed. The section's heading box says how many crystals you have.
- Under the coins a second, the top right lists each running boost on its own line, stacked one under another: for each kind the one that counts and its time left (for example "2x Coins 40m").

Sold for real money:
- **No Ads:** $1.99, one-time. Removes the banner ad for good. Ads the player chooses to watch, like doubling offline earnings, stay available.
- **Starter Pack** ($3.99, once): 500 Eon Crystals, 2.5 million coins, 25 Epic Parts, and three weapons at Mk I: the Rare Cryo Lance, Heavy Blaster and Ion Beam (tiles in order of rarity: gold, gold, purple on top, then the Rare weapon first below) (each goes to the first ship without it; when every ship has it, it comes as the parts that build it unless it beats one ship's copy). It sits at the top of the Shop with a live countdown, on offer for 3 days from the first time the game was opened; its loot is shown as tiles, crystals and coins on gold, the parts on purple, the weapons in their rarity colours (`firstOpenAt` in the save, set for older saves the first time they load), and is gone once bought or when the week ends.
- Eon Crystals: 100 for $0.99, 500 for $4.99, 1,000 for $7.49, 5,000 for $29.99, 10,000 for $49.99.
- The 10,000 pack's first purchase pays 5,000 bonus crystals (`PACK_BONUS` in balance.ts), once per save. From the first Shop visit after reaching sector 100 (the save remembers it), its card carries a gold "+5,000 Bonus" ribbon, read out with the price, and buying it says "+15,000 Eon Crystals, with the 5,000 bonus". Bought before the ribbon has shown, the first purchase pays 2,500 extra instead (`PACK_BONUS.gift`), worded as a thank-you gift ("+10,000 Eon Crystals, plus 2,500 more as a thank-you gift"). Nothing announces the ribbon. After that first purchase the ribbon goes and the pack pays 10,000.
- Parts: 250 Rare Parts for $1.99, 100 Epic Parts for $4.99, 50 Legendary Parts for $9.99.
- **Longer offline storage** (permanent upgrades): 1 day for $0.99, 3 days for $2.49, 7 days for $4.99. The free limit is 12 hours.

Each purchase takes a second tap to confirm. A Restore Purchases button at the bottom of the Shop brings back one-time purchases (No Ads and offline storage) after a reinstall or on a new phone; until billing is connected it only re-applies what the save already has. The stores' billing is not connected yet: in test builds purchases complete without a charge and the Shop says so.

Nothing in the game costs more than 5,000 Eon Crystals, and the biggest prices match a crystal pack (500, 1,000, 5,000).

Nothing that can only be bought with money is needed to progress. Drones, the colony and every region are all reachable for free.

## Accessibility

- Opening the game shows a "Tap anywhere to start" screen while sound is on, headed "Welcome Back" (or "Welcome, Pilot" on a device that has never played, since the opening show has just named the game), because browsers and phones only allow sound after the first tap; that tap turns sound on so the laser hum and every effect play from the start. Any first tap or key clears it.

- Every button, number and screen works with VoiceOver and TalkBack.
- Spoken Updates are short and spaced out so the screen reader isn't flooded.
- A Status button, first in the top bar and heard only by screen readers, reads the sector, the asteroid (or a giant's seconds left), its health, coins, Eon Crystals and income in one go, ahead of anything waiting to be spoken.
- Settings for seeing and hearing the game (see Settings, Accessibility): text size, high contrast, colour-blind support, mono audio, sound captions and how far apart spoken updates come.
- Asteroids break with a real explosion: a crack, a deep boom, a rumble with a light reverb tail of about a second (longer for giants) and debris raining down, plus each type's own flavour. A low shelf under 180 Hz turns the deepest lows down: 15 dB on common and rare asteroids, which break all the time, and 5 dB (about 45%) on epic, legendary and giant breaks, landmarks included; haptics on big hits and boss kills.
- Colony life is carried by sound too. Built now: soft generated music in the colony (warm and wandering) and a soundtrack of recorded songs in orbit (see Orbit soundtrack below); the plaza fountain with splashing droplets, muffled chatter by the Cantina and the Supply Depot, birds over the gardens and the docks beacon. Each colony sound gets louder and moves left or right as you scroll towards it, so you can hear where you are. Planned: footsteps and docking ships.
- A "What's happening" feed narrates the colony ("Grenn is watering the greenhouse. A trader just docked."). New lines are read aloud only if the player turns that on.
- Visitor prompts are normal dialogs with the resident's name, their message and clear buttons.
- Greenhouse pots read their state: "Pot 3, Starbloom, needs water, ready in 40 minutes."
- Nothing in the game depends on seeing the screen.

## Launch screen
Opening the game plays a short show on the purple of the phone's own splash (the system splash before it is that purple and nothing else, on Android and iPhone, so there is no jump). Your own ship, in its current skin with your pilot, rises from the bottom on full thrust and slows to hover in the middle, bobbing gently, its engine flames flickering and exhaust smoke puffing out behind it: a trail while it climbs, a soft billowing cloud while it hovers (`SMOKE` in src/launchShow.ts). The title, "Orbit" over "Homestead" in the game's gold title lettering with a thick dark outline, pops in above it a word at a time. When the game is ready the ship blasts off the top of the screen, the two words sliding apart to the left and right to let it through, and the purple fades into the play screen. The ship and the title move with the browser's own smooth transforms, so they stay smooth while the game works behind. With reduced motion the ship and the title fade in at the centre and everything fades out together. The timings are `SHOW` in launchShow.ts.

While the show plays the game warms up behind it, back to back: the colony is painted and every weapon, face and region picture is measured, so the first trip home and the first menus open without a pause (what doesn't fit carries on in quiet moments). The game behind draws only 10 frames a second while covered. The ship leaves as soon as the warm-up is done, but not before 2.5 seconds from the start and by 3 seconds at the latest (`LAUNCH` in main.ts). Pop-ups due at the start (Offline Earnings, Daily Supplies, tips, the tutorial) wait until the show has gone.

A painted colony welcome picture (the Greenhouse District under its shield with five residents waving) is kept for later use: `scripts/splash/launch.png`, painted by `scripts/splash/render.mjs` with the game's own art; `scripts/splash/assets.py` would make the app's launch images from it.
## Technology

- Game code in TypeScript. The playfield is drawn on a canvas; every menu, button and number is real interface markup so screen readers work natively.
- Phones limit how much memory all canvases may use together, so each asteroid's images are freed the moment nothing draws them (the live asteroid, its flying shards, a giant pulling away), and the cached damage numbers and rock chips are freed when they're cleared. A frame that fails is logged and skipped rather than stopping the game.
- **Smooth menus and scenes:**
  - While any menu or pop-up is open, the scene behind it (space or the colony) is drawn at 30 frames a second. The menu itself is unaffected.
  - Pictures in menus (weapon icons, pilot and resident faces, region pictures) are painted once and copied after that (`canvasCache.ts`).
  - A few seconds after launch, in quiet moments, the game paints the colony out of sight and measures every weapon and face. This is done in small steps, so neither the first trip home nor the first menu visit pauses.
  - The colony's painted scenery is reused on every later visit, unless the screen size changes.
- Packaged for both stores with Capacitor.
- iPhone builds on GitHub's Mac runners (same setup as the owner's other iOS apps), uploaded to TestFlight. Android builds here or on GitHub.
- Saves on the device, with cloud saves through Game Center and Google Play Games.
- Achievements on both. (The leaderboards are the game's own; see Leaderboards.)
- Reminders (phone apps only, through the device's own scheduled notifications, no server): crops ripe (when everything planted is ripe), Ondra's shuttle landed, Kip back with a part, offline storage full, and daily supplies (tomorrow at 10am once claimed, or 6pm if not yet claimed). Nothing goes off between 10pm and 8am; those wait until 8am. They are set when the game goes into the background and cleared when it comes back.
- **Stepping away:** the game counts as in the background whenever the player isn't looking at it: the page hidden or put away (home screen, another tab or app) or the window losing focus (Control Center, another window). The music pauses, every sound goes quiet and the game stops, then picks up on return (a tap or key also counts as back) with the time away paid out like a closed game. The Android app also reports its own pauses (screen off, another app), and if the game stops drawing for 2.5 seconds while the page still claims to be on screen (some phones' web views when the screen sleeps), it counts as away too until drawing resumes. `checkPresence` in `main.ts`.
- **On a computer** (the web version with a mouse; `deskzoom.ts`): the game keeps a phone's proportions, a column 440 px wide, and is scaled up to show 860 px of height so it fills the window like a phone screen (1.26x on a 1920x1080 window, 1.67x on 2560x1440; windows about a phone's height or shorter stay at 1x). It works like the browser's own zoom: the page is zoomed and the game is told the window size, element boxes, pointer positions and pixel density at that zoom, so taps, drags, menus and canvases all line up and stay sharp. Menus sized to the window use `--view-w` and `--view-h` instead of vw and vh. Phones, tablets, the apps and browsers without the standard zoom behaviour are left as they are.
- **More than one copy open:** each run has a name that sorts by when it began (`run` in the save). Starting over or loading a save gives a new one, and any other copy of the game open on the same device takes up that newer run at its next save instead of writing its older progress over it.
- **No zoom:** quick taps never zoom the page. Everything is `touch-action: manipulation` (the playfield keeps `none` for swipe steering and the colony `pan-y` for scrolling) and the viewport caps the scale at 1, since Safari ignores `user-scalable=no`. The phone asks permission the first time you plant a crop or claim a reward. Settings, Gameplay, Reminders turns them off. Planned: side modes ready again.
- Ads through Google AdMob, purchases through the stores' own billing.

## Store requirements

- **Apple:** existing developer account. The game is fully bundled and works offline with native features, so it isn't a thin web wrapper.
- **Google Play:** $25 one-time account if needed. New personal accounts need a closed test with at least 12 testers for 14 days before going public.
- Both stores need a privacy policy, data-collection answers (ads use device identifiers) and an age rating. iPhone shows Apple's tracking prompt before personalised ads. Drafts of the privacy policy and store listing (descriptions, keywords, age rating and data-safety answers, screenshot list) are in `store/`.
- App id `com.cruelwinter.orbithomestead` on both stores. iPhone-only on the App Store (iPads run it in iPhone mode).
- Android release signing: the upload key and its passwords are kept outside the repo in `~/.config/orbit-homestead/` (copy on the backup drive); `android/app/build.gradle` reads them for release builds. A Play-ready bundle: `npm run build:store`, `npx cap sync android`, then `./gradlew bundleRelease` in `android/` (out: `app/build/outputs/bundle/release/app-release.aab`).

## Build order

1. **Playable Belt prototype:** asteroids, three upgrades, sectors, offline earnings, sound. Playable in a browser and on the owner's phone.
2. **Hangar:** weapons, crates, merging, drones.
3. **Colony:** buildings, residents, visits, greenhouse.
4. **Side modes and Eon Crystals.**
5. **Ads, purchases, cloud saves, achievements.**
6. **Colony Shield and raids.**
7. **Store builds,** TestFlight and the Google Play closed test.
8. **Launch.**

## Orbit soundtrack

Twenty-two recorded songs play in orbit, one after another, never overlapping: a song fades out over its last 3 seconds, 1.5 seconds of quiet follow, then the next rises in over its own fade-in, 1 to 4 seconds (the Fade-in column below: calm songs ease in, beat-driven ones come in quickly; the rise is eased, gain following the square of time; `fadeIn` in tracks.ts is the game's part, which is short for songs whose recording already rises in) (skipping fades out over 0.8 seconds with a short pause). The colony keeps its own soft music; the song pauses there and carries on where it stopped. When the app is left or the phone's screen turns off, all sound stops at once and the sound engine sleeps until the game is back on screen. Songs are listed in `src/tracks.ts` in unlock order with their titles and artists; the source files are in `music/orbit` and `scripts/encode-music.py` turns them into the game's copies in `public/music` (AAC 96 kbps), evened out so one song flows into the next without a jump in feel: a slow leveler lifts long quiet stretches halfway towards the song's loud parts (at most 8 dB, following the song over about 12 seconds so it never pumps, and never turning anything down), light compression softens drum hits (firmer for punchy songs), a gentle bass trim tames the bassiest songs, then every song is set to -16 LUFS with drum-heavy ones up to 1.2 dB under it. A song's own fade-in is kept unless it is too slow: Nostalgia's is shortened from about 7.5 seconds to 4 (`INTRO` in the script). The settings are constants at the top of the script.

- **Main theme:** Moonlit Reverie. It's first in the list, so it's the first song a new player hears, playing under the tutorial.
- **Unlocking:** 4 songs from the start, then each region brings three more (4 + 18 = all 22 by the last region). A newly unlocked song plays next, and its card says NEW.

| Unlocks | Song | Artist | Fade-in |
|---|---|---|---|
| From the start | Moonlit Reverie | Nick Petrov | 2.5 s |
| From the start | Adrift | Hanna Lindgren | 2 s |
| From the start | Deja Vu | Auxjack | 1.5 s |
| From the start | Yesterday | Aventure | 2 s |
| Ember Reach | Letting Go of the Day | Hanna Lindgren | 3 s |
| Ember Reach | Orbit | Van Sandano | 1.5 s |
| Ember Reach | Unbreakable Resolve | Lunar Years | 1 s |
| Frostveil Expanse | Inner Calm | Resonant Circuits | 2.5 s |
| Frostveil Expanse | Pink Lotus | Resonant Circuits | 2 s |
| Frostveil Expanse | Echoes From The Mountain | Sound EGO | 2.5 s |
| Verdant Drift | Soft Pine | Jobii | 2 s |
| Verdant Drift | Low Orbit | Jobii | 1.5 s |
| Verdant Drift | Silent Waves | Nick Petrov | 2 s |
| Solaris Supercluster | Sloth | Auxjack | 1.5 s |
| Solaris Supercluster | Nostalgia | Aiyo | 4 s |
| Solaris Supercluster | Sunlit Depths | Sound EGO | 2 s |
| Void Rift | Sensai Masopi Sky | DEX 1200 | 3 s |
| Void Rift | Empyrean | Boone River | 4 s |
| Void Rift | Embracing The Sky | Nick Petrov | 1.5 s |
| Eon Core | Breathing Room | Dylan Sitts | 1.5 s |
| Eon Core | Cyberline | Ben Elson | 1 s |
| Eon Core | Against All Odds | Nick Petrov | 1 s |
- **Order:** songs nobody has heard yet play first, in unlock order (the save remembers each song heard by name, so songs added later still come up as new); after that the unlocked songs cycle in order, carrying on from the last one after a restart.
- **Player:** a small pill under the gear and Eco button with a disc, a Pause/Play button and a Next song button. When a song starts, or the disc is tapped, a card with its title and artist rolls out of the pill (the disc rolls with it; with reduced motion the card rolls more slowly and evenly, 0.9 seconds out and 0.75 back, the disc takes a slower turn and the words fade in place instead of sliding) and rolls back in after 5 seconds, its words fading out as it shrinks (tapping the disc while the card is out leaves it in place, turns the disc once more and restarts the 5 seconds); screen readers hear "Now playing: title by artist". Pausing is remembered across restarts. The disc turns slowly and calmly while a song plays (once every 9 seconds, every 16 with reduced motion or in Eco Mode) and holds its place while paused. Settings, Sound has a Music Volume slider (under Sounds Volume) and a Music switch (first of the sound switches); the slider sets the songs and the colony's music on their own, on top of the main Volume. The player hides in the colony and when the Music switch is off.
- **Phone media player:** the browser game tells the phone what's playing, so the lock screen and Android's notification-shade player show the song's title and artist (album Orbit Homestead) over the game's cover, `public/media-cover.jpg`: the Hauler with an empty cockpit and its engines lit on a purple starfield, 2048 by 1024. The cover is wide because Android stretches it across the whole player card; the rocket sits in the middle with room around it, so neither that card nor a square crop cuts it off. The player's Pause, Play and Next buttons work like the game's own. Nothing plays from them while the game is away (see Stepping away).

## Eco Mode

The top bar has the settings gear on the left, the coin and crystal pills on the right, and the Sector label and stage track centred on the screen between them: the two sides take equal room (as wide as the wider side), the Sector block fills what's left (120 to 230 pixels), and on narrow phones the Sector label shrinks a little to stay on one line.

A leaf "Eco" switch sits beside the settings gear, between it and the sector meter, with the music player under the two (matching the coin and crystal pills on the right). When the top bar is too narrow for that (the Sector block would get less than its label needs, sized for the sector's giant label "Sector 217 Giant!" so nothing moves when the giant comes, or under 120 px), it sits under the gear instead, with the player below it. The Sector block always keeps at least 16 px clear of the gear column and of the coin and crystal pills (their icons included). It stays centred between two equal side columns when it fits there; when big coin numbers widen the pills, each side takes its own width and the Sector block centres in the gap between them. A label still too wide splits over two lines ("Sector 217" over "Giant!"), and only then shrinks. It's also in Settings, Visuals. It saves battery while still looking finished: the game draws 30 frames a second instead of the screen's full rate, at a slightly lower resolution on sharp screens; the background barely drifts (stars, clouds and planets move at 8% of full speed, `SKY_PACE` in `render.ts`, the fast white streaks don't appear and the stars stop twinkling, and the region's moving landmark, such as Verdant Drift's auroras, runs at half speed); fewer rock chips and dust puffs fly (the same as Reduced effects); the crystal icon stops twinkling; and every gun fires at a slow, zen pace of about 1.2 shots a second (Fire Rate level 2). Each gun earns its damage every frame at its real rate, counting the weak spot and bonuses as they are at that moment (critical hits at their average worth), and each slow shot delivers exactly what was earned since the last one. So Eco Mode never hits harder or sooner: lining up on the weak spot only as a slow shot fires earns nothing extra, switching Eco on and off neither gains nor loses damage, and a giant's countdown pays in whatever is still banked before it can end the fight. Eon Laser beams stay a steady, unbroken beam. Taps and the Eon Laser hold work as normal.

## Settings

In menus, a heading that starts a new group sits about twice as far from the group above it as from its own items, so it reads with what follows. Titles, headings, section names, setting names, tabs and banners are written in title case (Daily Supplies, Trading Post, Heading Home), with short joining words lower case mid-title (and, of, the, to, for, in). Buttons that do something (Got it, Claim) and sentences stay in sentence case.


The Settings sheet has four sections, plus a fifth in the browser version only. While the master Sound switch is off, the sound and music switches under it dim. Sound, Display, Gameplay and Accessibility are drop-downs, each folded shut every time Settings opens; tapping a heading opens or closes that section, and any number can be open at once. Get the App always shows in full.
- The sound engine always runs at 48 kHz (`ENGINE_RATE` in audio.ts) rather than the phone's current output rate, so starting the game while a Bluetooth car kit or headset is in hands-free (call) mode doesn't leave the sound at call quality. The Developer Panel shows the rate.
- **Sound:** a master switch, a Master Volume slider (everything, music included; no description under it; at 100% the output runs at `OUT_LEVEL` 0.75 into a limiter that keeps the loudest moments from crackling, both in audio.ts) and a Sounds Volume slider (game and colony sounds only, under the Master Volume), a Music Volume slider (the songs and the colony's music on their own, under the Master Volume; Sounds and Music start at 100% and go up to 150% for a quiet room or a car, the limiter catching the peaks; Master stops at 100%; at 100% the orbit songs play at `LEVEL` 0.38 in jukebox.ts and the colony tune at 0.83 in music.ts, the colony a little calmer than orbit), then separate switches for music, ship sounds (shots, taps, Eon Laser), drone sounds, asteroid sounds (explosions, weak-spot pings, rare and giant asteroid alerts), menu sounds (buttons, crates, building and upgrades, collecting) and colony sounds (the fountain, birds, chatter and the docks).
- **Sound levels** (loudness as heard on a phone speaker, all at full volume): everyday sounds sit lowest (shots, crystal pings, the Upgrade and "not enough" taps); breaks, chimes, collecting, crates and building in the middle; the giant's cues (arriving, escaping, close calls) at about the same level as each other, with the 10-second hurry jingle (`HURRY_LEVEL` 0.146) a decibel above them; epic, legendary and giant breaks above the rest. The orbit songs sit a little under the effects.
- **Display:** Eco Mode; effects (full, or reduced with fewer chips and dust; Eco Mode always reduces them); damage numbers (all, ship only, drones only, off); exact coin and crystal amounts (1,240,512 instead of 1.24M, every digit up to 999 quintillion; past that 1.2345678e45, eight significant digits instead of three, `EXACT_DIGITS_BELOW` and `EXACT_PRECISION` in format.ts; screen readers hear the same exact amounts for coins, crystals and prices; an upgrade price too wide for its card drops the coin and breaks over two lines at a comma, and a long income line shrinks until the top bar fits; damage numbers stay compact).
- **Gameplay:** swipe sensitivity (50% to 250%, default 130%: the ship moves 30% further than the finger), menu side (Left, the default, or Right: the side menu and its pop-out tab move to that edge (both always start below the top bar and music player), the Challenge Giant tab moves to the other one, and the ship, drones and asteroid make room on the menu's side), retry giants automatically, auto-equip, confirm before spending Eon Crystals (a crystal purchase then takes a second tap within 4 seconds), and reminders (phone apps only).
- **Fitting text:** nothing is cut off or runs past an edge at any phone size or text size. Text wraps; a word too long for its tile (day cards, Kip's odds, Hangar buttons, sheet titles) shrinks to fit instead. On a narrow sheet (a small phone or big text) a colony row's button drops under its text, full width. Toasts wrap onto a second line, and the now-playing card grows a line for a long title, folding back to a pill when it rolls up. Centred text and short labels split into even lines; left-aligned lists (tip bullets) and longer descriptions fill each line from the left instead, so a bullet never shrinks into a narrow column. Text never ends on one lone word, a new sentence's first word never sits alone at the end of a line ("Tap a building" stays together), and a short bracketed phrase such as "(2 so far)" always stays on one line. All of this is applied to every screen and to text written later (`keepTogether.ts`, with the `text-wrap-style` rules at the top of style.css). Tile grids fill their rows evenly instead of leaving a short last row (`evenGrid.ts`). On phones 380 px wide or less, pop-ups use more of the width with a smaller icon, so every tip fits without scrolling at the largest text size; with big text there, shop prices and the Supply Crate price drop under their words at full width, the ship picture shrinks, and a weapon's damage moves under its name. Checked on every screen, every tip and every tutorial bubble at 320, 360, 402 and 1280 px wide with normal and extra-large text, including uneven rows, split brackets, lone last words, stranded sentence starts and squeezed lists.
- **Accessibility:** text size (Normal, Large at 115% or Extra large at 130%: every bit of text in menus, the top bar, cards and the damage numbers and asteroid labels in the play area grows; upgrade card lines shrink back to fit their card if a number gets long, and in the Docks the Travel button moves under the region's text); high contrast (muted text turns full ink on light panels and white on dark ones, see-through panels go solid, outlines thicken, greyed-out items stay readable and the keyboard focus ring turns yellow); colour-blind support (crafting parts carry their rarity's letter, C, R, E or L, in place of the coloured hub, and the green of full health and the lined-up ring on the weak spot turns sky blue); mono audio (the whole mix plays in both ears); sound captions (a note under the top bar for about 2.6 seconds when an alert sounds: a rare, epic or legendary asteroid, a giant arriving, the hurry-up jingle with the seconds left, a close-call win, a giant getting away and a crystal comet; screen readers skip the note since spoken updates already cover these); spoken updates; spoken update pace (Relaxed, Normal or Quick: the gap between announcements is 1.6, 1 or 0.6 times the normal 1.4 seconds plus a little per letter); reduce motion (follows the phone's own setting until the player switches it, after which the switch alone decides; among other things the background moves at 45% speed with no fast white streaks, between full speed and Eco Mode's slow drift, and screen shake and the asteroid's squash on hits keep only a tenth of their strength); screen shake; vibration.
- **Version:** the foot of Settings shows the game's version ("Version 0.84.5"), read from the Android build's versionName (`__APP_VERSION__` in vite.config.ts).
- **Get the App** (browser only): a Download for Android button that opens the download page.

## Building the apps

The game is wrapped with Capacitor (`capacitor.config.ts`, app id `com.cruelwinter.orbithomestead`). Fonts are bundled, so the app works offline.
- **Android:** `npx vite build && npx cap sync android`, then in `android/` run `./gradlew assembleDebug` with `JAVA_HOME` set to a Java 21 JDK and `ANDROID_HOME` to the Android SDK. The APK lands in `android/app/build/outputs/apk/debug/`. Updates must be signed with the same key (`~/.android/debug.keystore`) or Android refuses to install them over the old copy. Phones whose system WebView is older than Chrome 99 have no canvas `roundRect`, which nearly every drawing uses; `src/polyfills.ts` supplies one there (loaded first in `main.ts`), so the game draws on those phones too. Test with `roundRect` deleted from `CanvasRenderingContext2D` and `Path2D` to see the game as such a phone does.
- **Web version updates itself:** every build writes `version.json` next to the game with its build id (`vite.config.ts`). The web page checks it when it opens, every 5 minutes, and whenever the tab comes back into view or is restored. If a newer build is up, a page opened in the last few seconds reloads straight away; one that's been running says "A new version of the game is out. Updating in 3 seconds." (on screen and to screen readers), saves, and reloads at an address with `?v=<build id>`, so the browser can't hand back an old copy. It reloads once per build, never in a loop. The phone apps skip this and update through their installs. The code is `src/update.ts`.
- **Download page:** https://cruelwinter.org/orbit-app/ is styled like the game (its own display font and Fredoka, starry sky, cream panels with ink outlines): the app icon and a one-line pitch, a Download for Android button with the version and size, a Play in your browser button, two screenshots (orbit and the colony) with a short feature list, and numbered steps for installing or updating. The screenshots are `server/orbit-app/*.webp`; the fonts are copied in at publish. `scripts/deploy-app.sh` publishes `release/orbit-homestead.apk` there, and `scripts/deploy-web.sh` runs it after the web game. The page source is `server/orbit-app/index.html`.
- **iOS:** needs a Mac with Xcode (a macOS GitHub Actions runner works), via `npx cap add ios`.


## Store builds
- `npm run build:store` (vite `--mode store`) builds what goes to Google Play and the App Store: the same game with the Developer Panel left out (`__STORE__`). Test builds and the web version keep it. Real-money purchases (`src/billing.ts`) and rewarded ads (`src/ads.ts`) stay in test mode until the store billing and AdMob are connected and their `LIVE` switches are set.