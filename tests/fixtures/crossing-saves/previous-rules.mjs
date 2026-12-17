/* eslint-disable -- bundled from the source of d6385dc2, kept as built; see README.md */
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
	"canoe-cargo"
];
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
//#endregion
//#region src/puzzles/sha256.ts
/** SHA-256 over the UTF-8 bytes of a JS string. Hermes has no crypto global and packs must verify offline. */
const K = new Int32Array([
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
function createSha256() {
	const h = new Int32Array([
		1779033703,
		3144134277,
		1013904242,
		2773480762,
		1359893119,
		2600822924,
		528734635,
		1541459225
	]);
	const w = /* @__PURE__ */ new Int32Array(64), block = /* @__PURE__ */ new Uint8Array(64);
	let used = 0, total = 0, pendingHigh = 0;
	const compress = () => {
		for (let i = 0; i < 16; i++) w[i] = block[i * 4] << 24 | block[i * 4 + 1] << 16 | block[i * 4 + 2] << 8 | block[i * 4 + 3];
		for (let i = 16; i < 64; i++) {
			const x = w[i - 15], y = w[i - 2];
			const s0 = (x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3;
			const s1 = (y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10;
			w[i] = w[i - 16] + s0 + w[i - 7] + s1 | 0;
		}
		let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], j = h[7];
		for (let i = 0; i < 64; i++) {
			const s1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
			const t1 = j + s1 + (e & f ^ ~e & g) + K[i] + w[i] | 0;
			const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
			j = g;
			g = f;
			f = e;
			e = d + t1 | 0;
			d = c;
			c = b;
			b = a;
			a = t1 + t2 | 0;
		}
		h[0] += a;
		h[1] += b;
		h[2] += c;
		h[3] += d;
		h[4] += e;
		h[5] += f;
		h[6] += g;
		h[7] += j;
	};
	const push = (byte) => {
		block[used++] = byte;
		total++;
		if (used === 64) {
			compress();
			used = 0;
		}
	};
	const point = (code) => {
		if (code < 128) push(code);
		else if (code < 2048) {
			push(192 | code >> 6);
			push(128 | code & 63);
		} else if (code < 65536) {
			push(224 | code >> 12);
			push(128 | code >> 6 & 63);
			push(128 | code & 63);
		} else {
			push(240 | code >> 18);
			push(128 | code >> 12 & 63);
			push(128 | code >> 6 & 63);
			push(128 | code & 63);
		}
	};
	return {
		update(text, start = 0, end = text.length) {
			for (let i = start; i < end; i++) {
				const code = text.charCodeAt(i);
				if (pendingHigh) {
					const high = pendingHigh;
					pendingHigh = 0;
					if (code >= 56320 && code <= 57343) {
						point(65536 + (high - 55296 << 10) + (code - 56320));
						continue;
					}
					point(65533);
				}
				if (code >= 55296 && code <= 56319) pendingHigh = code;
				else if (code >= 56320 && code <= 57343) point(65533);
				else point(code);
			}
		},
		bytes: () => total,
		hex() {
			if (pendingHigh) {
				point(65533);
				pendingHigh = 0;
			}
			const bits = total * 8, length = total;
			push(128);
			while (used !== 56) push(0);
			const high = Math.floor(bits / 4294967296), low = bits >>> 0;
			for (const n of [high, low]) {
				push(n >>> 24);
				push(n >>> 16 & 255);
				push(n >>> 8 & 255);
				push(n & 255);
			}
			total = length;
			return Array.from(h, (n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
		}
	};
}
function sha256Hex(text) {
	const sha = createSha256();
	sha.update(text);
	return sha.hex();
}
//#endregion
//#region src/arcade/dares.ts
/** Inline bank slots 500–508, one per game, far above the packed puzzle range that grows from 0. */
const arcadeDareBank = Object.fromEntries(arcadeIds.map((id, i) => [id, 500 + i]));
/** Dare slots 4000–4071: eight per game, in shelf-independent `arcadeIds` order. Append only. */
const slot = (game, n) => 4e3 + arcadeIds.indexOf(game) * 8 + n;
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
	{
		slot: slot("crab-crossing", 0),
		game: "crab-crossing",
		level: "w2-2",
		fact: "clean",
		at: "least",
		value: 1,
		title: "One clean crossing",
		detail: "Make one whole crossing without a bump."
	},
	{
		slot: slot("crab-crossing", 1),
		game: "crab-crossing",
		level: "w5-3",
		fact: "clean",
		at: "least",
		value: 2,
		title: "Two clean crossings",
		detail: "Make two whole crossings without a bump."
	},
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
	{
		slot: slot("fruit-bat-flight", 0),
		game: "fruit-bat-flight",
		level: "w1-6",
		fact: "fruit",
		at: "least",
		value: 15,
		title: "Collect 15 fruit",
		detail: "Fly through the fruit. Bumps are fine."
	},
	{
		slot: slot("fruit-bat-flight", 1),
		game: "fruit-bat-flight",
		level: "w4-4",
		fact: "fruit",
		at: "least",
		value: 28,
		title: "Collect 28 fruit",
		detail: "Fly through the fruit in the gusts. Bumps are fine."
	},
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
	{
		slot: slot("canoe-cargo", 0),
		game: "canoe-cargo",
		level: "w1-6",
		fact: "rows",
		at: "least",
		value: 2,
		title: "Two canoes at once",
		detail: "Send two canoes with one piece."
	},
	{
		slot: slot("canoe-cargo", 1),
		game: "canoe-cargo",
		level: "w5-2",
		fact: "rows",
		at: "least",
		value: 3,
		title: "Three canoes at once",
		detail: "Send three canoes with one piece."
	}
];
const arcadeDare = (slotId) => arcadeDares.find((d) => d.slot === slotId);
const ownDares = (game) => arcadeDares.filter((d) => d.game === game);
/** One bank entry per dare. The hash binds the dare's meaning, so tuning a level's speed keeps its mark. */
const dareMeaning = (d) => JSON.stringify({
	game: d.game,
	level: d.level,
	fact: d.fact,
	at: d.at,
	value: d.value
});
/** Inline banks and pick-up dares, registered with the frozen manifest. No codec: real-time rounds never pause. */
function arcadeDareCatalog() {
	const banks = /* @__PURE__ */ new Map(), dares = /* @__PURE__ */ new Map();
	for (const game of arcadeIds) {
		const own = ownDares(game);
		if (!own.length) continue;
		const slotId = arcadeDareBank[game];
		banks.set(slotId, {
			slot: slotId,
			engine: game,
			rules: 1,
			entries: own.map((d, i) => ({
				ordinal: slotId * 1024 + i,
				hash: sha256Hex(dareMeaning(d))
			})),
			awards: own.map(() => 0),
			cove: false
		});
		own.forEach((d, i) => dares.set(d.slot, {
			kind: "pick-up",
			help: "allowed",
			bank: slotId,
			puzzle: i
		}));
	}
	return {
		banks,
		dares,
		codecs: /* @__PURE__ */ new Map(),
		contexts: /* @__PURE__ */ new Set()
	};
}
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
const gameId = (v) => arcadeIds.includes(v);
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
	].includes(v.breakMinutes) || !(v.recent === null || gameId(v.recent)) || !obj(v.people) || Object.keys(v.people).length > 5 || !Array.isArray(v.scores) || v.scores.length > 45) return false;
	if (!v.scores.every((s) => exact(s, [
		"game",
		"name",
		"score"
	]) && gameId(s.game) && typeof s.name === "string" && !!s.name.trim() && s.name === s.name.trim() && [...s.name].length <= 24 && !/[\u0000-\u001f]/.test(s.name) && int(s.score))) return false;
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
		]) || Object.hasOwn(p, "helperDefaultV2") && p.helperDefaultV2 !== true || Object.hasOwn(p, "session") && !validReefSession(p.session) || typeof p.helper !== "boolean" || !obj(p.games) || !Object.entries(p.games).every(([g, progress]) => gameId(g) && validGame(progress, p.helperDefaultV2 === void 0)) || !uniqueList(p.stickers, stickerIds) || !Array.isArray(p.rounds) || p.rounds.length > 40 || new Set(p.rounds).size !== p.rounds.length || !p.rounds.every(roundId)) return false;
		if (p.session && p.rounds.includes(p.session.round)) return false;
		if (p.chest === null) return true;
		const c = p.chest;
		return exact(c, [
			"game",
			"level",
			"round",
			"sticker"
		]) && gameId(c.game) && validLevelId(c.level) && roundId(c.round) && p.rounds.includes(c.round) && stickerIds.includes(c.sticker) && validGame(p.games[c.game], p.helperDefaultV2 === void 0) && !!p.games[c.game].stars[c.level];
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
		if (!person.chest || person.chest.round !== action.round) return a;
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
				const name = [...action.name.replace(/[\u0000-\u001f]/g, " ").trim().replace(/\s+/g, " ")].slice(0, 24).join("") || "Family";
				const scores = [...a.scores.filter((s) => s.game !== action.game || s.name !== name), {
					game: action.game,
					name,
					score: Math.max(action.score, ...a.scores.filter((s) => s.game === action.game && s.name === name).map((s) => s.score))
				}].sort((x, y) => y.score - x.score);
				next = {
					...a,
					scores: arcadeIds.flatMap((id) => scores.filter((s) => s.game === id).slice(0, 5))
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
			games: Object.fromEntries(Object.entries(p.games).map(([game, g]) => [game, {
				...g,
				openWorlds: openedWorlds(g.stars)
			}]))
		}]))
	};
}
//#endregion
//#region src/state/bankFacts.ts
const packedBank = (bank) => "first" in bank;
const bankSize = (bank) => packedBank(bank) ? bank.count : bank.entries.length;
const bankAward = (bank, index) => typeof bank.awards === "number" ? bank.awards : bank.awards[index];
//#endregion
//#region src/state/saveBits.ts
/** Portable canonical RFC4648. No Buffer/browser globals on Hermes. */
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const plain = (v) => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype && Object.keys(v).every((k) => ![
	"__proto__",
	"constructor",
	"prototype"
].includes(k));
const exactKeys = (v, keys) => Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const uint = (v, max = 4294967295) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const asciiId = (v, max = 80) => typeof v === "string" && new RegExp(`^[a-z0-9][a-z0-9:._-]{0,${max - 1}}$`).test(v) && ![
	"constructor",
	"prototype",
	"__proto__"
].includes(v);
const hashId = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
function utf8Bytes(raw) {
	let bytes = 0;
	for (const c of raw) {
		const point = c.codePointAt(0);
		bytes += point < 128 ? 1 : point < 2048 ? 2 : point < 65536 ? 3 : 4;
	}
	return bytes;
}
const jsonBytes = (value) => utf8Bytes(JSON.stringify(value));
function base64(bytes) {
	let text = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const n = bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
		text += alphabet[n >>> 18] + alphabet[n >>> 12 & 63] + (i + 1 < bytes.length ? alphabet[n >>> 6 & 63] : "=") + (i + 2 < bytes.length ? alphabet[n & 63] : "=");
	}
	return text;
}
function unbase64(text, byteLength) {
	if (typeof text !== "string" || text.length !== Math.ceil(byteLength / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) return null;
	const bytes = [];
	for (let i = 0; i < text.length; i += 4) {
		const n = alphabet.indexOf(text[i]) * 262144 + alphabet.indexOf(text[i + 1]) * 4096 + Math.max(0, alphabet.indexOf(text[i + 2])) * 64 + Math.max(0, alphabet.indexOf(text[i + 3]));
		bytes.push(n >>> 16 & 255);
		if (text[i + 2] !== "=") bytes.push(n >>> 8 & 255);
		if (text[i + 3] !== "=") bytes.push(n & 255);
	}
	return bytes.length === byteLength && base64(bytes) === text ? bytes : null;
}
function unpack(text, count, width) {
	const bytes = unbase64(text, Math.ceil(count * width / 8));
	if (!bytes) return null;
	const used = count * width % 8;
	if (used && bytes[bytes.length - 1] >>> used) return null;
	return Array.from({ length: count }, (_, i) => {
		let n = 0;
		for (let bit = 0; bit < width; bit++) {
			const at = i * width + bit;
			n |= (bytes[at >>> 3] >>> (at & 7) & 1) << bit;
		}
		return n;
	});
}
//#endregion
//#region src/state/sessionContent.ts
const pools = /* @__PURE__ */ new WeakMap();
const poolFor = (catalog) => {
	let p = pools.get(catalog);
	if (!p) {
		p = {
			pinned: /* @__PURE__ */ new Map(),
			recent: /* @__PURE__ */ new Map()
		};
		pools.set(catalog, p);
	}
	return p;
};
const key = (bank, index) => `${bank.slot}:${packedBank(bank) ? bank.packHash : "inline"}:${index}`;
var ContentPendingError = class extends Error {
	constructor() {
		super("Puzzle content is still loading. Your saved work is kept. Please retry.");
		this.name = "ContentPendingError";
	}
};
/** A cache miss is a loading state, never a corrupt-save verdict. No hashes originate in saved data. */
function sessionHash(bank, index, catalog) {
	if (!packedBank(bank)) return bank.entries[index]?.hash;
	const p = poolFor(catalog), id = key(bank, index), hash = p.pinned.get(id) ?? p.recent.get(id);
	if (hash === void 0) throw new ContentPendingError();
	return hash;
}
//#endregion
//#region src/state/challenge.ts
const realTimeArcade = new Set(arcadeIds.filter((id) => id !== "reef-builder"));
/** F2 owns generated registrations. An empty catalog intentionally accepts no invented content. */
const saveCatalog = {
	banks: /* @__PURE__ */ new Map(),
	codecs: /* @__PURE__ */ new Map(),
	dares: /* @__PURE__ */ new Map(),
	contexts: /* @__PURE__ */ new Set()
};
const dareBits = (raw) => {
	if (raw === "") return Array(4096).fill(0);
	const bits = unpack(raw, 4096, 1);
	return bits?.some(Boolean) ? bits : null;
};
const challengeLimit = (cove = false) => cove ? 72e3 : 104e3;
function validRef(v, catalog, cove = false, structural = false) {
	if (!plain(v) || !exactKeys(v, [
		"bank",
		"puzzle",
		"engine",
		"rules",
		"hash"
	]) || !uint(v.bank, 511) || !uint(v.puzzle, 1023) || !asciiId(v.engine) || !uint(v.rules, 65535) || !v.rules || !hashId(v.hash)) return false;
	const bank = catalog.banks.get(v.bank);
	return !!bank && v.puzzle < bankSize(bank) && (!cove || !!bank?.cove) && bank?.engine === v.engine && bank.rules === v.rules && (structural && packedBank(bank) || sessionHash(bank, v.puzzle, catalog) === v.hash);
}
/** Stored packed slots stay inert until Continue; no content I/O or engine replay at load. */
function validStoredChallengeSession(v, owner, catalog = saveCatalog, cove = false) {
	return checkSession(v, owner, catalog, cove, true);
}
function checkSession(v, owner, catalog, cove, structural) {
	if (!plain(v) || !exactKeys(v, [
		"version",
		"owner",
		"game",
		"id",
		"ordinal",
		"revision",
		"puzzle",
		"codec",
		"payload",
		"selectedDares",
		"partner",
		"result",
		"credited"
	]) || v.version !== 1 || v.owner !== owner || realTimeArcade.has(v.game) || !asciiId(v.game) || !asciiId(v.id, 100) || !uint(v.ordinal, 2147483646) || !v.ordinal || !uint(v.revision, 2147483647) || !asciiId(v.codec) || !validRef(v.puzzle, catalog, cove, structural) || v.puzzle.engine !== v.game || !(v.partner === null || asciiId(v.partner, 40) && v.partner !== owner) || typeof v.credited !== "boolean" || !Array.isArray(v.selectedDares) || v.selectedDares.length > 3 || new Set(v.selectedDares).size !== v.selectedDares.length || !v.selectedDares.every((slot) => {
		const dare = uint(slot, 4095) ? catalog.dares.get(slot) : void 0;
		return !!dare && dare.bank === v.puzzle.bank && dare.puzzle === v.puzzle.puzzle;
	}) || jsonBytes(v) > 4096) return false;
	const codec = catalog.codecs.get(v.codec);
	if (!codec || codec.game !== v.game || cove && !codec.cove) return false;
	try {
		const session = v;
		const deferred = structural && packedBank(catalog.banks.get(session.puzzle.bank));
		if (!deferred && !codec.validate(session)) return false;
		const result = deferred ? session.result : codec.evaluate(session);
		if (JSON.stringify(result) !== JSON.stringify(v.result) || v.credited && result === null) return false;
		if (result === null) return true;
		if (!plain(result) || !exactKeys(result, [
			"event",
			"awards",
			"dares",
			"cost",
			"solution"
		]) || ![
			"helped",
			"together",
			"independent"
		].includes(result.event) || !uint(result.awards, 3) || result.awards & ~(bankAward(catalog.banks.get(v.puzzle.bank), v.puzzle.puzzle) ?? 0) || !Array.isArray(result.dares) || new Set(result.dares).size !== result.dares.length || !result.dares.every((slot) => v.selectedDares.includes(slot)) || !(result.cost === null || uint(result.cost)) || !(result.solution === null || hashId(result.solution))) return false;
		if (v.partner !== null && result.event !== "together" || v.partner === null && result.event === "together") return false;
		return result.dares.every((slot) => {
			const dare = catalog.dares.get(slot);
			return result.event === "independent" || dare.help === "allowed" && ![
				"clean",
				"whole",
				"own-read"
			].includes(dare.kind);
		});
	} catch {
		return false;
	}
}
const tupleArray = (v, max, size) => Array.isArray(v) && v.length <= max && v.every((row) => Array.isArray(row) && row.length === size);
const uniqueKeys = (v, width) => new Set(v.map((row) => JSON.stringify(row.slice(0, width)))).size === v.length;
function validChallengeProgress(v, owner, catalog = saveCatalog, cove = false) {
	if (!asciiId(owner, 40) || !plain(v) || !exactKeys(v, [
		"version",
		"banks",
		"dares",
		"nextOrdinal",
		"paused",
		"signals",
		"bests",
		"recent",
		"cursors",
		"practice",
		"choice",
		"solutions"
	]) || v.version !== 1 || jsonBytes(v) > challengeLimit(cove) || !uint(v.nextOrdinal, 2147483647) || !v.nextOrdinal || !tupleArray(v.banks, 512, 3) || !uniqueKeys(v.banks, 1)) return false;
	let last = -1;
	for (const [slot, states, awards] of v.banks) {
		const bank = uint(slot, 511) ? catalog.banks.get(slot) : void 0;
		if (!bank || cove && !bank.cove || slot <= last) return false;
		last = slot;
		const codes = unpack(states, bankSize(bank), 3), bits = unpack(awards, bankSize(bank), 2);
		if (!codes || !bits || codes.some((n) => n === 7) || bits.some((n, i) => n & ~(bankAward(bank, i) ?? 0) || n && codes[i] < 2)) return false;
	}
	const dares = cove ? v.dares === "" ? [] : null : dareBits(v.dares);
	if (!dares || dares.some((n, i) => n && !catalog.dares.has(i))) return false;
	if (!Array.isArray(v.paused) || v.paused.length > (cove ? 4 : 8) || !v.paused.every((s) => validStoredChallengeSession(s, owner, catalog, cove) && s.ordinal < v.nextOrdinal) || new Set(v.paused.map((s) => s.game)).size !== v.paused.length || new Set(v.paused.map((s) => s.ordinal)).size !== v.paused.length || !v.paused.every((s, i) => !i || v.paused[i - 1].game < s.game)) return false;
	const ref = (bank, puzzle) => uint(bank, 511) && uint(puzzle, 1023) && !!catalog.banks.get(bank) && puzzle < bankSize(catalog.banks.get(bank)) && (!cove || !!catalog.banks.get(bank)?.cove);
	if (!tupleArray(v.bests, cove ? 128 : 256, 3) || !uniqueKeys(v.bests, 2) || !v.bests.every(([b, p, n]) => ref(b, p) && uint(n)) || !tupleArray(v.recent, cove ? 32 : 64, 2) || !uniqueKeys(v.recent, 2) || !v.recent.every(([b, p]) => ref(b, p)) || !tupleArray(v.cursors, cove ? 64 : 128, 2) || !uniqueKeys(v.cursors, 1) || !v.cursors.every(([b, n]) => uint(b, 511) && catalog.banks.has(b) && (!cove || catalog.banks.get(b).cove) && uint(n)) || !tupleArray(v.practice, cove ? 16 : 64, 3) || !uniqueKeys(v.practice, 1) || !v.practice.every(([ctx, helped, clean]) => asciiId(ctx, 16) && catalog.contexts.has(ctx) && uint(helped) && uint(clean)) || !tupleArray(v.signals, cove ? 8 : 32, 5) || !uniqueKeys(v.signals, 1) || !v.signals.every(([ctx, recent, failures, rating, dismissed]) => asciiId(ctx, 16) && catalog.contexts.has(ctx) && typeof recent === "string" && /^[chf]{0,5}$/.test(recent) && uint(failures, 999) && [
		"easy",
		"right",
		"hard",
		null
	].includes(rating) && typeof dismissed === "boolean") || !tupleArray(v.solutions, cove ? 16 : 32, 3) || !uniqueKeys(v.solutions, 3) || !v.solutions.every(([b, p, h]) => ref(b, p) && hashId(h))) return false;
	return v.choice === null || Array.isArray(v.choice) && v.choice.length === 3 && typeof v.choice[0] === "string" && [...catalog.banks.values()].some((b) => b.engine === v.choice[0] && (!cove || b.cove)) && ["deep-water", "endless"].includes(v.choice[1]) && uint(v.choice[2], 6) && v.choice[2] > 0;
}
//#endregion
export { arcadeDareCatalog, arcadeTransition, dareBits, migrateArcade, validArcade, validChallengeProgress };
