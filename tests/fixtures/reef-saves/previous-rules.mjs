/* eslint-disable -- bundled from the source of 87da8bdd, kept as built; see README.md */
//#region src/arcade/types.ts
/** Stable IDs shared with the later arcade slices. No UI or native imports in this API. */
const arcadeIds = [
	"reef-builder",
	"shell-song",
	"rail-parade",
	"crab-crossing",
	"palm-patrol",
	"beach-ball",
	"fruit-bat-flight",
	"lagoon-run",
	"canoe-cargo",
	"fruit-splash",
	"tall-order"
];
/**
* The off switch, a build constant: a game listed here is known to the build but plays, lists and counts nowhere.
* Turning a game on means deleting its id from this list. Both new games are switched off: saves may name them,
* and their data is kept exactly as an unknown game's is.
*/
const arcadeOffIds = ["fruit-splash", "tall-order"];
/** Known to this build and switched on. Every action, list, route and badge count reads this. */
const playableArcade = (id) => arcadeIds.includes(id) && !arcadeOffIds.includes(id);
const playableArcadeIds = arcadeIds.filter(playableArcade);
/**
* An arcade game this build keeps but doesn't play: a short lowercase name of letters, digits and single hyphens,
* at most 32 characters, that isn't playable here (unknown, or known and switched off). Saves keep its data
* exactly, still checked for shape, and nothing shows or counts it.
*/
const keptArcadeId = (id) => typeof id === "string" && id.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && !playableArcade(id);
const worldIds = [
	"w1",
	"w2",
	"w3",
	"w4",
	"w5",
	"w6",
	"learn"
];
const validLevelId = (v) => typeof v === "string" && /^(w[1-6]|learn)-[1-8]$/.test(v);
const worldOf = (id) => id.split("-")[0];
const levelNumber = (id) => Number(id.split("-")[1]);
function starCount(stars) {
	return Object.values(stars).reduce((sum, n) => sum + (n ?? 0), 0);
}
const allLevelIds = worldIds.flatMap((world) => Array.from({ length: 8 }, (_, i) => `${world}-${i + 1}`));
const worldStars = {
	w1: 0,
	w2: 12,
	w3: 30,
	w4: 50,
	w5: 75,
	w6: 100,
	learn: 0
};
//#endregion
//#region src/arcade/games/reef-builder/engine.ts
/** Original coral silhouettes; complexity grows after each tray is used. */
const SHAPES = [
	[[0, 0]],
	[[0, 0], [0, 1]],
	[[0, 0], [1, 0]],
	[
		[0, 0],
		[0, 1],
		[0, 2]
	],
	[
		[0, 0],
		[1, 0],
		[2, 0]
	],
	[
		[0, 0],
		[1, 0],
		[1, 1]
	],
	[
		[0, 0],
		[0, 1],
		[1, 0],
		[1, 1]
	],
	[
		[0, 0],
		[0, 1],
		[0, 2],
		[0, 3]
	],
	[
		[0, 1],
		[1, 0],
		[1, 1],
		[1, 2]
	],
	[
		[0, 0],
		[1, 0],
		[2, 0],
		[2, 1]
	],
	[
		[0, 0],
		[0, 1],
		[0, 2],
		[1, 0],
		[1, 1],
		[1, 2]
	]
];
const worldRank = (id) => ({
	w1: 0,
	w2: 1,
	w3: 2,
	w4: 3,
	w5: 4,
	w6: 5,
	learn: 0
})[worldOf(id)];
const fixtureMoves = [
	[
		10,
		10,
		10,
		10,
		10,
		10,
		12,
		12
	],
	[
		13,
		13,
		13,
		16,
		16,
		16,
		19,
		19
	],
	[
		19,
		19,
		19,
		21,
		19,
		19,
		21,
		21
	],
	[
		20,
		20,
		20,
		23,
		22,
		22,
		25,
		25
	],
	[
		29,
		29,
		29,
		31,
		31,
		31,
		34,
		34
	],
	[
		30,
		30,
		30,
		34,
		34,
		34,
		37,
		37
	],
	[
		4,
		4,
		6,
		6,
		9,
		9,
		10,
		10
	]
];
const reefLevels = allLevelIds.map((id, n) => {
	const index = levelNumber(id), world = worldOf(id), rank = worldRank(id), learning = world === "learn";
	const target = learning ? 2 + Math.floor((index - 1) / 2) : 3 + rank * 2 + Math.floor((index - 1) / 3);
	const greatMoves = fixtureMoves[Math.floor(n / 8)][n % 8] ?? (learning ? target + 2 : target * 3);
	const rocks = learning || rank < 3 ? [] : rank === 3 ? [18, 45] : rank === 4 ? [
		10,
		26,
		37,
		53
	] : [
		9,
		22,
		33,
		46,
		49,
		62
	];
	return {
		id,
		index,
		world,
		name: learning ? [
			"Two corals make ten",
			"Ten along the reef",
			"Find a number partner",
			"A cross of ten",
			"Three number corals",
			"Ten in two directions",
			"Leave room for ten",
			"A reef full of tens"
		][index - 1] : `${[
			"Little lagoon",
			"Corner garden",
			"Deep reef",
			"Current caves",
			"Winding nursery",
			"Scattered atoll"
		][rank]} ${index}`,
		goal: "lines",
		target,
		greatMoves,
		goodMoves: greatMoves + (learning ? 3 : 4),
		startingRows: 1,
		rocks,
		complexity: learning ? 1 : Math.min(SHAPES.length, 7 + rank + Math.floor((index - 1) / 4)),
		...learning ? { targetSum: 10 } : {},
		goals: [
			learning ? `Make ${target} lines of 10` : `Clear ${target} lines`,
			`Finish in ${greatMoves + (learning ? 3 : 4)} moves`,
			`Finish in ${greatMoves} moves`
		]
	};
});
function placementCells(s, piece, row, col) {
	if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
	const cells = piece.cells.map(([r, c]) => [row + r, col + c]);
	if (cells.some(([r, c]) => r < 0 || r >= 8 || c < 0 || c >= 8 || s.board[r * 8 + c])) return null;
	if (s.level !== "endless" && s.level.targetSum) {
		const target = s.level.targetSum;
		const next = [...s.board];
		cells.forEach(([r, c]) => {
			next[r * 8 + c] = piece.value;
		});
		if (cells.some(([r, c]) => Array.from({ length: 8 }, (_, i) => next[r * 8 + i]).reduce((a, b) => a + b, 0) > target || Array.from({ length: 8 }, (_, i) => next[i * 8 + c]).reduce((a, b) => a + b, 0) > target)) return null;
	}
	return cells.map(([r, c]) => r * 8 + c);
}
function hasReefMove(s) {
	for (const piece of s.pieces) if (piece) {
		for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) if (placementCells(s, piece, row, col)) return true;
	}
	return false;
}
const reefGoalValue = (s) => s.level === "endless" ? s.score : s.level.goal === "lines" ? s.lines : s.level.goal === "fish" ? s.rescued : s.score;
const object = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const exact$1 = (v, keys) => object(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const integer = (v, max = 99999999) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
function validReef(v) {
	if (object(v) && "helped" in v) {
		const { helped, ...rest } = v;
		return typeof helped === "boolean" && validReef(rest);
	}
	if (!exact$1(v, [
		"version",
		"appearance",
		"level",
		"board",
		"fish",
		"pieces",
		"seed",
		"helper",
		"moves",
		"lines",
		"rescued",
		"score",
		"status",
		"event",
		"lastClear",
		"lastFish",
		"lastFishCells",
		"lastPoints",
		"message"
	]) || !(v.level === "endless" || reefLevels.some((l) => JSON.stringify(l) === JSON.stringify(v.level))) || !Array.isArray(v.board) || v.board.length !== 64 || !v.board.every((n) => integer(n, 9)) || !Array.isArray(v.fish) || new Set(v.fish).size !== v.fish.length || !v.fish.every((n) => integer(n, 63) && v.board[n]) || !Array.isArray(v.pieces) || v.pieces.length !== 3) return false;
	if (!v.pieces.every((p) => p === null || exact$1(p, [
		"cells",
		"value",
		"color"
	]) && integer(p.value, 9) && p.value > 0 && integer(p.color, 3) && Array.isArray(p.cells) && SHAPES.some((shape) => JSON.stringify(shape) === JSON.stringify(p.cells))) || !integer(v.seed, 4294967295) || typeof v.helper !== "boolean" || ![
		v.moves,
		v.lines,
		v.rescued,
		v.score,
		v.lastFish,
		v.lastPoints,
		v.event
	].every((n) => integer(n)) || ![
		"playing",
		"cleared",
		"full",
		"stopped"
	].includes(v.status) || typeof v.message !== "string" || v.message.length > 400) return false;
	for (const cells of [v.lastClear, v.lastFishCells]) if (!Array.isArray(cells) || new Set(cells).size !== cells.length || !cells.every((n) => integer(n, 63))) return false;
	if (v.version !== 2 || !Array.isArray(v.appearance) || v.appearance.length !== 64 || !v.appearance.every((id, i) => v.board[i] ? integer(id, 3) : id === -1)) return false;
	const s = v;
	if (s.event !== s.moves || s.lastFish !== s.lastFishCells.length || s.lastFishCells.some((n) => !s.lastClear.includes(n)) || s.level !== "endless" && s.level.rocks.some((i) => s.board[i] !== 9 || s.fish.includes(i) || s.lastClear.includes(i))) return false;
	return (s.status !== "playing" || hasReefMove(s)) && (s.status !== "full" || !hasReefMove(s)) && (s.status !== "cleared" || s.level !== "endless" && reefGoalValue(s) >= s.level.target) && (s.status !== "stopped" || s.level === "endless");
}
//#endregion
//#region src/practice/types.ts
function validPracticeSettings(v) {
	if (!v || typeof v !== "object" || Array.isArray(v)) return false;
	const s = v;
	return Object.keys(s).length >= 4 && Object.keys(s).length <= 6 && Object.keys(s).every((k) => [
		"enabled",
		"subject",
		"limit",
		"operation",
		"mathStage",
		"readingStage"
	].includes(k)) && typeof s.enabled === "boolean" && [
		"math",
		"reading",
		"mixed"
	].includes(s.subject) && [10, 20].includes(s.limit) && [s.mathStage, s.readingStage].every((stage) => stage === void 0 || stage === "stretch" || stage === "deep") && [
		"add",
		"subtract",
		"mixed"
	].includes(s.operation);
}
new Int32Array([
	1116352408,
	1899447441,
	3049323471,
	3921009573,
	961987163,
	1508970993,
	2453635748,
	2870763221,
	3624381080,
	310598401,
	607225278,
	1426881987,
	1925078388,
	2162078206,
	2614888103,
	3248222580,
	3835390401,
	4022224774,
	264347078,
	604807628,
	770255983,
	1249150122,
	1555081692,
	1996064986,
	2554220882,
	2821834349,
	2952996808,
	3210313671,
	3336571891,
	3584528711,
	113926993,
	338241895,
	666307205,
	773529912,
	1294757372,
	1396182291,
	1695183700,
	1986661051,
	2177026350,
	2456956037,
	2730485921,
	2820302411,
	3259730800,
	3345764771,
	3516065817,
	3600352804,
	4094571909,
	275423344,
	430227734,
	506948616,
	659060556,
	883997877,
	958139571,
	1322822218,
	1537002063,
	1747873779,
	1955562222,
	2024104815,
	2227730452,
	2361852424,
	2428436474,
	2756734187,
	3204031479,
	3329325298
]);
//#endregion
//#region src/arcade/games/fruit-bat-flight/play/words.ts
/**
* The dares' words: only golden fruit counts. Title and detail are no part of a
* dare's meaning (dares.ts hashes the rest), so a saved mark never depends on them.
*/
const FLIGHT_DARE_WORDS = {
	"w1-6": ["Collect 15 golden fruit", "Fly through the golden fruit. Bumps are fine."],
	"w4-4": ["Collect 28 golden fruit", "Fly through the golden fruit in the gusts. Bumps are fine."]
};
Object.fromEntries(arcadeIds.map((id, i) => [id, 500 + i]));
/** Dare slots 4000–4087: eight per game, in shelf-independent `arcadeIds` order. Append only. */
const slot = (game, n) => 4e3 + arcadeIds.indexOf(game) * 8 + n;
/**
* Crab Crossing counts `clean` in stretches: 10 new rows in a row without a bump, which is what one clean
* crossing was in earlier builds. The words are no part of the dare's meaning, and a saved mark never depends on them.
*/
const crabDare = (n, level, value, title, detail) => ({
	slot: slot("crab-crossing", n),
	game: "crab-crossing",
	level,
	fact: "clean",
	at: "least",
	value,
	title,
	detail
});
/** Fruit Bat's dares ask for fruit; only golden fruit counts, so its words say so. */
const flightDare = (n, level, value) => {
	const [title, detail] = FLIGHT_DARE_WORDS[level];
	return {
		slot: slot("fruit-bat-flight", n),
		game: "fruit-bat-flight",
		level,
		fact: "fruit",
		at: "least",
		value,
		title,
		detail
	};
};
/**
* Canoe Cargo's dares count the rows one bundle sends: in the canoe hold each full row sails as a canoe.
* The words are no part of the dare's meaning, and the word games read the earlier words for both dares from
* their own frozen copy (src/wordgames/lexicon.ts), so the wording adds or takes away no word.
*/
const cargoDare = (n, level, value, title, detail) => {
	return {
		slot: slot("canoe-cargo", n),
		game: "canoe-cargo",
		level,
		fact: "rows",
		at: "least",
		value,
		title,
		detail
	};
};
const arcadeDares = [
	{
		slot: slot("reef-builder", 0),
		game: "reef-builder",
		level: "w1-4",
		fact: "fish",
		at: "least",
		value: 4,
		title: "Free 4 fish",
		detail: "Clear a line through a fish to let it swim free."
	},
	{
		slot: slot("reef-builder", 1),
		game: "reef-builder",
		level: "w5-4",
		fact: "fish",
		at: "least",
		value: 8,
		title: "Free 8 fish",
		detail: "Clear lines through 8 fish, around the rocks."
	},
	{
		slot: slot("shell-song", 0),
		game: "shell-song",
		level: "w1-6",
		fact: "replays",
		at: "most",
		value: 0,
		title: "Listen-only song",
		detail: "Echo each song without tapping Replay. A slip is fine."
	},
	{
		slot: slot("shell-song", 1),
		game: "shell-song",
		level: "w3-6",
		fact: "replays",
		at: "most",
		value: 0,
		title: "Listen-only chorus",
		detail: "Echo each song without tapping Replay. A slip is fine."
	},
	{
		slot: slot("rail-parade", 0),
		game: "rail-parade",
		level: "w1-5",
		fact: "streak",
		at: "least",
		value: 6,
		title: "6 chicks in a row",
		detail: "Collect 6 chicks in a row without a bump."
	},
	{
		slot: slot("rail-parade", 1),
		game: "rail-parade",
		level: "w4-3",
		fact: "streak",
		at: "least",
		value: 12,
		title: "12 chicks in a row",
		detail: "Collect 12 chicks in a row without a bump."
	},
	crabDare(0, "w2-2", 1, "One clean stretch", "Hop 10 new rows in a row without a bump."),
	crabDare(1, "w5-3", 2, "Two clean stretches", "Hop 10 new rows in a row without a bump. Do it twice."),
	{
		slot: slot("palm-patrol", 0),
		game: "palm-patrol",
		level: "w1-5",
		fact: "aim",
		at: "least",
		value: 60,
		title: "Land 6 of 10 tosses",
		detail: "Aim well: land 6 of every 10 coconuts. Bumps are fine."
	},
	{
		slot: slot("palm-patrol", 1),
		game: "palm-patrol",
		level: "w3-4",
		fact: "aim",
		at: "least",
		value: 70,
		title: "Land 7 of 10 tosses",
		detail: "Aim well: land 7 of every 10 coconuts. Bumps are fine."
	},
	{
		slot: slot("beach-ball", 0),
		game: "beach-ball",
		level: "w2-1",
		fact: "rally",
		at: "least",
		value: 6,
		title: "Rally of 6",
		detail: "Hit gently so Bibi can return it. Keep one rally going for 6 hits."
	},
	{
		slot: slot("beach-ball", 1),
		game: "beach-ball",
		level: "w4-1",
		fact: "rally",
		at: "least",
		value: 8,
		title: "Rally of 8",
		detail: "Hit gently so Bibi can return it. Keep one rally going for 8 hits."
	},
	flightDare(0, "w1-6", 15),
	flightDare(1, "w4-4", 28),
	{
		slot: slot("lagoon-run", 0),
		game: "lagoon-run",
		level: "w1-3",
		fact: "shells",
		at: "least",
		value: 40,
		title: "Collect 40 shells",
		detail: "Follow the shell trail. Bumps are fine."
	},
	{
		slot: slot("lagoon-run", 1),
		game: "lagoon-run",
		level: "w3-5",
		fact: "shells",
		at: "least",
		value: 70,
		title: "Collect 70 shells",
		detail: "Follow the shell trail. Bumps are fine."
	},
	cargoDare(0, "w1-6", 2, "Two canoes at once", "Send two canoes with one bundle."),
	cargoDare(1, "w5-2", 3, "Three canoes at once", "Send three canoes with one bundle.")
];
const arcadeDare = (slotId) => arcadeDares.find((d) => d.slot === slotId);
//#endregion
//#region src/arcade/terminal.ts
const factIds = [
	"fish",
	"replays",
	"streak",
	"clean",
	"aim",
	"rally",
	"fruit",
	"shells",
	"powers",
	"rows"
];
/** Dare evidence is a few engine counts, never a frame log. */
function validFacts(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const entries = Object.entries(value);
	return entries.length <= 4 && entries.every(([k, n]) => factIds.includes(k) && typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 99999999);
}
//#endregion
//#region src/arcade/progress.ts
const stickerIds = [
	"reef-fish",
	"singing-shell",
	"little-crab",
	"sea-turtle",
	"moon-canoe",
	"sun-coral",
	"rainbow-fish",
	"star-shell",
	"coconut",
	"flying-fox",
	"lagoon-ray",
	"island-flower",
	"tiny-rail",
	"hermit-home",
	"sea-star",
	"jelly-light"
];
const outfitIds = [
	"island",
	"sunhat",
	"explorer",
	"starlight"
];
const outfitStars = {
	island: 0,
	sunhat: 12,
	explorer: 30,
	starlight: 60
};
function validReefSession(v) {
	if (obj(v) && Object.hasOwn(v, "dare")) {
		const { dare, ...rest } = v;
		const d = typeof dare === "number" ? arcadeDare(dare) : void 0;
		return !!d && d.game === "reef-builder" && validReefSession(rest) && rest.state.level !== "endless" && rest.state.level.id === d.level;
	}
	return exact(v, [
		"version",
		"game",
		"round",
		"state"
	]) && v.version === 1 && v.game === "reef-builder" && roundId(v.round) && validReef(v.state) && v.state.status === "playing";
}
const emptyGameProgress = () => ({
	stars: {},
	openWorlds: ["w1", "learn"],
	best: 0,
	outfit: "island",
	unlockedOutfits: ["island"],
	coached: false
});
const emptyArcadeLearner = () => ({
	helper: false,
	helperDefaultV2: true,
	games: {},
	stickers: [],
	rounds: [],
	chest: null
});
/** The name a free-play score is saved under: control characters and extra spaces removed, 24 letters at most. */
const boardName = (name) => [...name.replace(/[\u0000-\u001f]/g, " ").trim().replace(/\s+/g, " ")].slice(0, 24).join("") || "Family";
const emptyArcade = () => ({
	version: 1,
	music: false,
	breakMinutes: 0,
	unlockAll: false,
	people: {},
	recent: null,
	scores: []
});
const arcadeLearner = (arcade, owner = "family") => arcade && Object.hasOwn(arcade.people, owner) ? arcade.people[owner] : emptyArcadeLearner();
const gameProgress = (person, game) => person.games[game] ?? emptyGameProgress();
const openedWorlds = (stars) => worldIds.filter((id) => starCount(stars) >= worldStars[id]);
const openedOutfits = (stars) => outfitIds.filter((id) => starCount(stars) >= outfitStars[id]);
/** D1: stars are achievements, never keys. Every valid level and Endless opens with zero stars. */
const endlessOpen = (_p) => true;
const levelOpen = (_p, id) => validLevelId(id);
function offeredSticker(person, game, level) {
	const start = (arcadeIds.indexOf(game) * 7 + allLevelIds.indexOf(level)) % stickerIds.length;
	return Array.from({ length: stickerIds.length }, (_, i) => stickerIds[(start + i) % stickerIds.length]).find((id) => !person.stickers.includes(id)) ?? stickerIds[start];
}
const obj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v, keys) => obj(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const int = (v, max = 99999999) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
/** Actions name only playable games. */
const gameId = (v) => playableArcade(v);
/** A save may name a playable game or a kept one; both get the same shape checks. */
const savedGameId = (v) => playableArcade(v) || keptArcadeId(v);
/** Room for five Free Play names in every known game and in 15 kept ones, the same with any game switched off. */
const MAX_ARCADE_SCORES = (arcadeIds.length + 15) * 5;
const uniqueList = (v, ids) => Array.isArray(v) && v.length <= ids.length && new Set(v).size === v.length && v.every((id) => ids.includes(id));
const roundId = (v) => typeof v === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(v);
function validGame(v, legacy = false) {
	if (!exact(v, [
		"stars",
		"openWorlds",
		"best",
		"outfit",
		"unlockedOutfits",
		"coached"
	]) || !obj(v.stars) || !int(v.best) || typeof v.coached !== "boolean" || !Object.entries(v.stars).every(([id, stars]) => validLevelId(id) && int(stars, 3) && stars >= 1)) return false;
	const stars = v.stars;
	return uniqueList(v.openWorlds, worldIds) && (v.openWorlds.join() === openedWorlds(stars).join() || legacy && Object.keys(stars).every((id) => !/^w[456]-/.test(id)) && v.openWorlds.join() === openedWorlds(stars).filter((id) => ![
		"w4",
		"w5",
		"w6"
	].includes(id)).join()) && uniqueList(v.unlockedOutfits, outfitIds) && v.unlockedOutfits.join() === openedOutfits(stars).join() && v.unlockedOutfits.includes(v.outfit);
}
function validArcade(v) {
	if (!exact(v, [
		"version",
		"music",
		"breakMinutes",
		"unlockAll",
		"people",
		"recent",
		"scores"
	]) || v.version !== 1 || typeof v.music !== "boolean" || typeof v.unlockAll !== "boolean" || ![
		0,
		15,
		20,
		30,
		45
	].includes(v.breakMinutes) || !(v.recent === null || savedGameId(v.recent)) || !obj(v.people) || Object.keys(v.people).length > 5 || !Array.isArray(v.scores) || v.scores.length > MAX_ARCADE_SCORES) return false;
	if (!v.scores.every((s) => exact(s, [
		"game",
		"name",
		"score"
	]) && savedGameId(s.game) && typeof s.name === "string" && !!s.name.trim() && s.name === s.name.trim() && [...s.name].length <= 24 && !/[\u0000-\u001f]/.test(s.name) && int(s.score))) return false;
	if (new Set(v.scores.map((s) => `${s.game}:${s.name}`)).size !== v.scores.length) return false;
	return Object.entries(v.people).every(([id, p]) => {
		if (!/^[a-z0-9-]{1,40}$/.test(id) || !obj(p) || !exact(p, [
			"helper",
			"games",
			"stickers",
			"rounds",
			"chest",
			...Object.hasOwn(p, "helperDefaultV2") ? ["helperDefaultV2"] : [],
			...Object.hasOwn(p, "session") ? ["session"] : []
		]) || Object.hasOwn(p, "helperDefaultV2") && p.helperDefaultV2 !== true || Object.hasOwn(p, "session") && !validReefSession(p.session) || typeof p.helper !== "boolean" || !obj(p.games) || !Object.entries(p.games).every(([g, progress]) => savedGameId(g) && validGame(progress, gameId(g) && p.helperDefaultV2 === void 0)) || !uniqueList(p.stickers, stickerIds) || !Array.isArray(p.rounds) || p.rounds.length > 40 || new Set(p.rounds).size !== p.rounds.length || !p.rounds.every(roundId)) return false;
		if (p.session && p.rounds.includes(p.session.round)) return false;
		if (p.chest === null) return true;
		const c = p.chest;
		return exact(c, [
			"game",
			"level",
			"round",
			"sticker"
		]) && savedGameId(c.game) && Object.hasOwn(p.games, c.game) && validLevelId(c.level) && roundId(c.round) && p.rounds.includes(c.round) && stickerIds.includes(c.sticker) && validGame(p.games[c.game], gameId(c.game) && p.helperDefaultV2 === void 0) && !!p.games[c.game].stars[c.level];
	});
}
/** Checked again at the Store boundary; stale epoch/learner callbacks never reach this reducer. */
function arcadeTransition(before, owner, action) {
	const a = before ? migrateArcade(before) : emptyArcade(), person = arcadeLearner(a, owner);
	if (!/^[a-z0-9-]{1,40}$/.test(owner)) return a;
	let next = a, p = person;
	if (action.type === "preferences") next = {
		...a,
		music: action.music ?? a.music,
		breakMinutes: action.breakMinutes ?? a.breakMinutes
	};
	else if (action.type === "visit") {
		if (!gameId(action.game) || a.recent === action.game) return a;
		next = {
			...a,
			recent: action.game
		};
	} else if (action.type === "save-round") {
		if (!validReefSession(action.session) || person.rounds.includes(action.session.round) || person.session === action.session) return a;
		p = {
			...person,
			session: action.session
		};
	} else if (action.type === "helper") p = {
		...person,
		helper: action.value
	};
	else if (action.type === "skip-chest" || action.type === "claim-chest") {
		if (!person.chest || !gameId(person.chest.game) || person.chest.round !== action.round) return a;
		if (action.type === "claim-chest" && (!validPracticeSettings(action.config) || !/^(num|read)\.[a-z0-9-]{1,40}$/.test(action.result.skill) || typeof action.result.helped !== "boolean")) return a;
		p = {
			...person,
			chest: null,
			stickers: action.type === "claim-chest" ? [.../* @__PURE__ */ new Set([...person.stickers, person.chest.sticker])] : person.stickers
		};
	} else {
		if (!gameId(action.game)) return a;
		const progress = gameProgress(person, action.game);
		let g = progress;
		if (action.type === "coached") g = {
			...progress,
			coached: true
		};
		if (action.type === "outfit" && progress.unlockedOutfits.includes(action.outfit)) g = {
			...progress,
			outfit: action.outfit
		};
		if (action.type === "finish") {
			const dare = action.dare === void 0 ? null : arcadeDare(action.dare);
			if (action.facts !== void 0 && !validFacts(action.facts) || action.helped !== void 0 && typeof action.helped !== "boolean" || action.dare !== void 0 && (!dare || dare.game !== action.game || dare.level !== action.level)) return a;
			if (!roundId(action.round) || person.rounds.includes(action.round) || !int(action.score) || !int(action.stars, 3) || action.level !== "endless" && (!validLevelId(action.level) || !levelOpen(progress, action.level)) || action.level === "endless" && !endlessOpen(progress)) return a;
			const stars = { ...progress.stars };
			if (action.level !== "endless" && action.stars) stars[action.level] = Math.max(stars[action.level] ?? 0, action.stars);
			g = {
				...progress,
				stars,
				openWorlds: openedWorlds(stars),
				unlockedOutfits: openedOutfits(stars),
				best: Math.max(progress.best, action.score)
			};
			const chest = person.chest ?? (action.level !== "endless" && action.stars ? {
				game: action.game,
				level: action.level,
				round: action.round,
				sticker: offeredSticker(person, action.game, action.level)
			} : null);
			const rounds = [...p.rounds, action.round].filter((id) => id !== chest?.round).slice(chest ? -39 : -40);
			if (chest) rounds.unshift(chest.round);
			p = {
				...p,
				rounds,
				chest
			};
			if (p.session?.round === action.round) {
				const { session: _session, ...rest } = p;
				p = rest;
			}
			if (action.level === "endless" && action.score > 0) {
				const name = boardName(action.name);
				const scores = [...a.scores.filter((s) => s.game !== action.game || s.name !== name), {
					game: action.game,
					name,
					score: Math.max(action.score, ...a.scores.filter((s) => s.game === action.game && s.name === name).map((s) => s.score))
				}].sort((x, y) => y.score - x.score);
				next = {
					...a,
					scores: [...playableArcadeIds.flatMap((id) => scores.filter((s) => s.game === id).slice(0, 5)), ...a.scores.filter((s) => !gameId(s.game))]
				};
			}
		}
		if (g === progress) return a;
		p = {
			...p,
			games: {
				...p.games,
				[action.game]: g
			}
		};
	}
	if (p !== person) next = {
		...next,
		people: {
			...a.people,
			[owner]: p
		}
	};
	return validArcade(next) ? next : a;
}
/** Call only after strict validation. Never mutates the saved/recovery original. */
function migrateArcade(arcade) {
	if (!validArcade(arcade)) return arcade;
	if (Object.values(arcade.people).every((p) => p.helperDefaultV2 === true)) return arcade;
	return {
		...arcade,
		people: Object.fromEntries(Object.entries(arcade.people).map(([id, p]) => [id, p.helperDefaultV2 ? p : {
			...p,
			helper: false,
			helperDefaultV2: true,
			games: Object.fromEntries(Object.entries(p.games).map(([game, g]) => [game, gameId(game) ? {
				...g,
				openWorlds: openedWorlds(g.stars)
			} : g]))
		}]))
	};
}
//#endregion
export { arcadeTransition, migrateArcade, validArcade };
