// Each resident's backstory, told one chapter per friendship heart.

export interface Chapter { title: string; text: string }

export const STORIES: Record<string, Chapter[]> = {
  zib: [
    { title: 'The first hello', text: 'Zib was the first one to wave when your ship limped into orbit. "I saw your engine smoking from three asteroids away," Zib says. "I thought, that pilot needs a friend. Also a mechanic. Mostly a friend."' },
    { title: 'A very small planet', text: 'Zib grew up on a moon so small you could walk around it before lunch. "We had one tree. Everybody named it. It had forty names by the time I left."' },
    { title: 'Why Zib left', text: 'A passing freighter dropped a crate of seeds by mistake, and Zib planted every one. "The tree got lonely after that. Too many neighbours. So did I. I wanted to see where the seeds came from."' },
    { title: 'Counting stars', text: 'Some nights Zib sits on the cantina roof and counts stars out loud. Zib has never finished. "I lose count around nine thousand and start again. It\'s not about the number."' },
    { title: 'Home', text: '"You know what I figured out?" Zib says, handing you a Starbloom. "Home isn\'t a place you find. It\'s one you grow. You and me, we grew one." Zib looks very pleased with this and repeats it twice.' },
  ],
  pip: [
    { title: 'Serial number', text: 'Pip-9 is the ninth robot of a set of ten. "Number ten was the best one. Number ten got sold to a museum. I got sold to a scrap dealer. I have made my peace with this. Mostly."' },
    { title: 'Things that rattle', text: 'Pip keeps a list of every noise your ship makes. It is very long. "Your left thruster sounds sad on Tuesdays. I do not know why. I am investigating."' },
    { title: 'The spare bolt', text: 'Pip carries one bolt everywhere and won\'t say why. Finally: "It was the first thing anyone ever gave me. It does not fit anything. I keep it anyway."' },
    { title: 'Fixing hearts', text: '"Organics say a heart can break. I have studied this. There is no part number. I find this unacceptable." Pip has started a toolkit for it anyway. So far it holds tea and a blanket.' },
    { title: 'Upgrade complete', text: 'Pip beeps three times, which you have learned means happy. "I ran a diagnostic. Friendship module: installed. Warranty: lifetime. No returns." Pip hands you the spare bolt.' },
  ],
  mason: [
    { title: 'Old captain', text: 'Mason captained a hauler for thirty years and never lost cargo. "Lost a lot of sleep. Lost a mustache once, to an engine fire. Grew it back. Never lost cargo."' },
    { title: 'The Belt, back then', text: '"When I started, there was no colony here. Just rocks and quiet. Back then we\'d say the Belt would eat a ship and spit out the screws." He laughs. "Now there\'s a cantina. Times change."' },
    { title: 'The one that got away', text: 'There was a giant asteroid Mason chased for a whole season and never broke. "Big as a moon and twice as stubborn. I named it Gerald. Gerald, if you\'re out there, I\'m retired, you win."' },
    { title: 'Why he stayed', text: 'Mason was meant to pass through. Then Zib asked him to fix a fence, Pip asked him to tell a story, and the fence and the story both took a year. "Turns out I like being asked."' },
    { title: 'Passing the wheel', text: 'Mason gives you his old captain\'s cap. "Worn it through four ships and a war I don\'t talk about. It\'s yours now. Keep the cargo safe. And if you see Gerald, wave."' },
  ],
  quill: [
    { title: 'Eight arms, one map', text: 'Quill can draw a star map with all eight arms at once. "It\'s faster. It\'s also why I can never find a pen. They\'re always in some arm I forgot about."' },
    { title: 'Ink', text: 'Quill gets embarrassed and squirts a little ink. It happens more than Quill would like. "The first time I met you, I inked a whole chart. Don\'t tell anyone. You were very impressive."' },
    { title: 'The deep ocean', text: 'Quill comes from a water world with no land at all. "We navigated by currents. Up here it\'s gravity instead. Same idea. Everything pulls on everything."' },
    { title: 'The lost route', text: 'Quill is searching for a route an ancestor mapped long ago, a shortcut through the Belt that nobody else believes in. "The chart was half eaten by an eel. The half I have says it\'s real."' },
    { title: 'A chart for you', text: 'Quill gives you a small chart, carefully inked. It shows the colony, with a little drawing of you on it. "Every good map marks where home is. I wanted mine to be right."' },
  ],
  grizz: [
    { title: 'The goggles', text: 'Barry never takes off his goggles. Not to eat, not to sleep. "They\'re prescription," he says, which you suspect is not true. "Also they make me look like a pilot. Which I am."' },
    { title: 'Honey', text: 'Barry keeps a jar of space honey under his bunk. Space bees are very small and very angry. "Worth it," he says, showing you three tiny stings. "Absolutely worth it."' },
    { title: 'The race', text: 'Barry once flew in the Rim Rally and came second to last. "Last place was a rock. It wasn\'t even entered. It just drifted over the line." He is still a little upset about the rock.' },
    { title: 'Big and gentle', text: 'Kids from the docks climb on Barry like a jungle gym. He lets them. "When I was a cub, everybody ran from me. It\'s nice when they run toward you instead."' },
    { title: 'Bear hug', text: 'Barry gives you a hug that lifts you off the ground. "That\'s for being a good friend. I\'d share my honey too, but I have limits." Then he shares the honey.' },
  ],
  fenn: [
    { title: 'Finders keepers', text: 'Fenn has pulled something useful out of every wreck in the Belt. "People see junk. I see a door hinge, two good wires and a teapot that only needs a lid." Fenn has found eleven lids. None fit.' },
    { title: 'The visor', text: 'Fenn\'s welding visor never comes all the way off. "It was my mum\'s. She welded the first dock here, back before anyone else would come out this far. Every seam on that dock is hers."' },
    { title: 'A tail for balance', text: 'Fenn hangs off hulls by a boot and a tail while working. "Gravity\'s more of a suggestion out here. The tail keeps me honest. Mostly it keeps me from floating off with the spanners."' },
    { title: 'The ship in pieces', text: 'Behind the docks Fenn keeps a ship that has been almost finished for six years. "Every time it\'s nearly done, someone needs a part. So I give them the part. It\'s a very generous ship."' },
    { title: 'Salvaged together', text: 'Fenn hands you a little badge welded from scrap: two ships, side by side. "Made from the first piece I pulled off your hull, back when you crashed in. Best salvage I ever found. You, I mean, not the hull."' },
  ],
  lumi: [
    { title: 'A spark', text: 'Lumi was a spark that fell off a star and didn\'t burn out. "Most of us fade by morning. I didn\'t. I still don\'t know why. I try to make it count."' },
    { title: 'Night light', text: 'The kids in the colony ask Lumi to glow outside their windows at bedtime. Lumi always does. "Darkness isn\'t scary. It just needs a little company."' },
    { title: 'Missing the sky', text: 'Sometimes Lumi floats very high above the colony and goes quiet. "I can hear my star from up here. It hums. It\'s further away every year."' },
    { title: 'Brighter', text: 'Lumi has noticed something. "When I\'m happy, I shine a little more. Since I met you, the greenhouse plants grow toward me. Don\'t tell Zib, they\'ll get jealous."' },
    { title: 'Your own star', text: 'Lumi leaves a tiny light in your hand. It doesn\'t burn. "A piece of me. If you ever get lost out there, it\'ll hum the way home. Stars always know where their friends are."' },
  ],
  vex: [
    { title: 'Best pilot in the Belt', text: 'Vex tells everyone they are the best pilot in the Belt. When you point out you\'ve been flying here longer, Vex says, "Fine. Best pilot in the Belt who isn\'t you. For now."' },
    { title: 'The scar', text: 'Vex has a scar on one hand from a crash. The story changes every time: a pirate, a dragon, a vending machine. "The vending machine one\'s true. It took my last coin."' },
    { title: 'Flight school', text: 'Vex failed flight school twice before passing with the highest score in its history. "First time I was too fast. Second time I was too fast and too rude. Third time I was polite."' },
    { title: 'The rival', text: '"I came to the colony to beat you," Vex admits. "Then I watched you break a giant asteroid with half an engine. I decided learning from you would be faster."' },
    { title: 'Wingmate', text: 'Vex paints a small mark on your ship\'s wing, the same one on Vex\'s helmet. "Pilots only share that with their wingmate. Don\'t make it weird." Vex is smiling.' },
  ],
  navigator: [
    { title: 'The hood', text: 'Nobody has seen under the Navigator\'s hood. When you ask, the Navigator says, "A face. Two eyes. Probably. It\'s been a while since I checked."' },
    { title: 'Older than the Belt', text: '"I remember when these rocks were a planet," the Navigator says calmly. You assume it\'s a joke. The Navigator does not laugh. The Navigator rarely jokes.' },
    { title: 'The long walk', text: 'The Navigator has walked between stars, slowly, for longer than anyone can count. "Ships are faster. But you miss things. I once spent a century watching a comet grow a tail."' },
    { title: 'Why here', text: '"Every few thousand years I find a place worth stopping," the Navigator says. "Usually it\'s a beautiful nebula. This time it was a little colony with a cantina. Surprising."' },
    { title: 'A gift of time', text: 'The Navigator hands you a smooth stone, warm and humming. "From the planet these rocks once were. I\'ve carried it a long time. I think it wants to stay here, with you. So do I."' },
  ],
};

export function chapters(id: string): Chapter[] {
  return STORIES[id] ?? [];
}
