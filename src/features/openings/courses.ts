import type { Side } from '../../chess/types'

/** Course texts live next to their moves in English and Chinese; the other languages read the English. */
export interface Text {
  en: string
  zh: string
}

export interface CourseMove {
  san: string
  /** what the move is for, told while it is learned */
  note: Text
}

export interface CourseLine {
  id: string
  name: Text
  /** when this line comes up and what you get from it */
  intro: Text
  /** how many moves in, both sides counted, the line parts from the others: its last one names it */
  from: number
  /** from the usual start; the last move is the learner's */
  moves: CourseMove[]
}

export interface Course {
  id: string
  side: Side
  name: Text
  idea: Text
  lines: CourseLine[]
}

export const textIn = (v: Text, lang: string) => (lang.startsWith('zh') ? v.zh : v.en)

/** Where a line is played. */
export const linePath = (course: Course, line: CourseLine) => `/openings/learn/${course.id}/${line.id}`

/** The id a finished line has among the lessons done. */
export const progressId = (course: Course, line: CourseLine) => `opening:${course.id}:${line.id}`

const m = (san: string, en: string, zh: string): CourseMove => ({ san, note: { en, zh } })

/*
 * The learner has one answer to each position over a whole course (a test holds it to that), because the lines
 * end up as cards in one repertoire. `bun scripts/check-courses.ts` asks Stockfish about every move.
 */

const SPANISH = [
  m('e4', 'Takes the centre and opens the way for your bishop and queen.', '占住中心，给象和后让开路。'),
  m('e5', 'Black takes an equal share of the centre.', '黑方也占住一份中心。'),
  m('Nf3', 'Develops a knight and attacks the pawn on e5.', '出马，同时攻击 e5 兵。'),
  m('Nc6', 'Develops and defends e5.', '出子，并保护 e5。'),
  m('Bb5', 'This is the Ruy Lopez. The bishop leans on the knight that defends e5.', '这就是西班牙开局：象盯住保护 e5 的那只马。'),
]
const MORPHY = [
  ...SPANISH,
  m('a6', 'Asks the bishop what it wants. This is the most common answer.', '问象想干什么，这是最常见的应法。'),
  m('Ba4', 'Keeps leaning on the knight. Taking it and then e5 wins nothing: Qd4 hits the knight and e4, and Black gets the pawn back.', '继续盯住马。吃马再吃 e5 占不到便宜：Qd4 同时打马和 e4，兵会被拿回去。'),
]
const CASTLED = [
  ...MORPHY,
  m('Nf6', 'Develops and attacks your pawn on e4.', '出子，并攻击你的 e4 兵。'),
  m('O-O', 'King safe first. If Black takes e4, your rook comes to the open e-file.', '先让王安全。黑方若吃 e4，你的车就走上 e 线。'),
]

const CARO = [
  m('e4', 'White takes the centre.', '白方占住中心。'),
  m('c6', 'This is the Caro-Kann. It prepares d5, so a pawn can take back there.', '这就是卡罗-卡恩防御：准备走 d5，被吃时可以用兵吃回。'),
]
const CARO_D5 = [
  ...CARO,
  m('d4', 'White builds the full centre.', '白方建起完整的中心。'),
  m('d5', 'Hits e4 at once. White has to decide what to do with that pawn.', '立刻攻击 e4，白方必须决定这个兵怎么办。'),
]
const ADVANCE = [
  ...CARO_D5,
  m('e5', 'White pushes past and takes space.', '白方挺过去，占据空间。'),
  m('Bf5', 'Bishop out first, before e6 shuts it in. This is what the Caro-Kann has over the French.', '先出象，再走 e6，免得象被关住。这正是卡罗-卡恩比法兰西防御好的地方。'),
]
const EXCHANGE = [
  ...CARO_D5,
  m('exd5', 'White trades in the centre.', '白方在中心兑兵。'),
  m('cxd5', 'Take back with the c-pawn, towards the centre. The c-file is now yours to use.', '用 c 兵朝中心吃回，c 线也归你用了。'),
]

const RUY_LOPEZ: Course = {
  id: 'ruy-lopez',
  side: 'w',
  name: { en: 'Ruy Lopez', zh: '西班牙开局' },
  idea: {
    en: 'Press on the knight that holds e5, castle early, then build a centre with c3 and d4.',
    zh: '压住保护 e5 的马，早早易位，再用 c3 和 d4 建起中心。',
  },
  lines: [
    {
      id: 'closed',
      name: { en: 'Main line: Closed', zh: '主变：封闭变例' },
      intro: { en: 'The one you will meet most. Learn this first: the plan with c3 and d4 is the whole opening.', zh: '最常遇到的变化，先学它：c3 加 d4 的计划就是整个开局的核心。' },
      from: 10,
      moves: [
        ...CASTLED,
        m('Be7', 'Black gets ready to castle.', '黑方准备易位。'),
        m('Re1', 'Defends e4. Now taking on c6 and then e5 really is a threat.', '保护 e4。现在吃 c6 再吃 e5 就是真的威胁了。'),
        m('b5', 'Black stops that threat by pushing the bishop away.', '黑方把象赶走，解除威胁。'),
        m('Bb3', 'The bishop now looks at f7, the weakest square near the black king.', '象转而盯住 f7，黑王旁边最弱的一格。'),
        m('d6', 'Defends e5 and frees the other bishop.', '保护 e5，并放出另一只象。'),
        m('c3', 'Two jobs: it prepares d4, and gives the bishop c2 if Na5 comes.', '一举两得：准备 d4，而且黑方走 Na5 时象可以退到 c2。'),
        m('O-O', 'Black castles too.', '黑方也易位。'),
        m('h3', 'Stops Bg4, which would pin your knight and make d4 hard. Next you play d4.', '不让黑象到 g4 牵制你的马，否则 d4 很难走。下一步就是 d4。'),
      ],
    },
    {
      id: 'berlin',
      name: { en: 'Berlin Defence', zh: '柏林防御' },
      intro: { en: 'Black attacks e4 at once. Let the pawn go: you win it back with the easier game.', zh: '黑方立刻攻击 e4。让他吃：你会把兵赢回来，局面也更好下。' },
      from: 6,
      moves: [
        ...SPANISH,
        m('Nf6', 'Black skips a6 and attacks e4.', '黑方不走 a6，直接攻击 e4。'),
        m('O-O', 'Castle and leave e4 there. The e-file will win it back.', '易位，e4 先不管，之后靠 e 线拿回来。'),
        m('Nxe4', 'Black takes the pawn.', '黑方吃兵。'),
        m('Re1', 'Hits the knight, with the black king still on the same file.', '打马，而黑王还在同一条线上。'),
        m('Nd6', 'The knight steps back and attacks your bishop.', '马退回来，并攻击你的象。'),
        m('Nxe5', 'You have the pawn back. If Black takes the bishop, Nxc6 is a discovered check and wins the queen.', '兵拿回来了。黑方若吃象，Nxc6 就是闪将，直接赢后。'),
        m('Be7', 'Black blocks the e-file.', '黑方挡住 e 线。'),
        m('Bf1', 'The bishop goes home, safe, and your rook keeps the open file.', '象回家，很安全，车继续占着开放线。'),
        m('Nxe5', 'Black trades knights.', '黑方兑马。'),
        m('Rxe5', 'Take back with the rook. It stands well in the middle of the open file.', '用车吃回，它在开放线中间位置很好。'),
        m('O-O', 'Black castles.', '黑方易位。'),
        m('d4', 'Takes the centre and opens your last bishop. You have more space and no weak pawns.', '占住中心，放出最后一只象。你空间更大，也没有弱兵。'),
      ],
    },
    {
      id: 'open',
      name: { en: 'Open Defence', zh: '开放变例' },
      intro: { en: 'Black takes on e4 after a6. Open the centre with d4 while the black king is still there.', zh: '黑方在 a6 之后吃 e4。趁黑王还在中间，用 d4 打开中心。' },
      from: 10,
      moves: [
        ...CASTLED,
        m('Nxe4', 'Black takes the pawn and wants an open game.', '黑方吃兵，想要开放的局面。'),
        m('d4', 'Opens the centre. If Black grabs this one too, Re1 comes and the knight on e4 is in trouble.', '打开中心。黑方若连这个兵也吃，Re1 一来，e4 的马就麻烦了。'),
        m('b5', 'Pushes your bishop away first.', '先把你的象赶走。'),
        m('Bb3', 'Back, and looking at f7 and d5.', '退回来，盯住 f7 和 d5。'),
        m('d5', 'Black backs up the knight.', '黑方保护马。'),
        m('dxe5', 'You have the pawn back, and your e5 pawn takes f6 from the black pieces.', '兵拿回来了，e5 兵还不让黑子用 f6 格。'),
        m('Be6', 'Defends d5.', '保护 d5。'),
        m('c3', 'Gives the bishop c2, where it will look at h7.', '给象留出 c2，到那里它就盯着 h7。'),
        m('Bc5', 'Black looks at f2.', '黑方盯住 f2。'),
        m('Nbd2', 'Challenges the strong knight on e4. Trading it leaves your pieces free.', '挑战 e4 的强马，兑掉它，你的子就活了。'),
      ],
    },
    {
      id: 'modern-steinitz',
      name: { en: 'Modern Steinitz (and a trap)', zh: '现代斯坦尼茨（有陷阱）' },
      intro: { en: 'Black plays d6 after a6. Going d4 at once can lose your bishop, so c3 comes first.', zh: '黑方在 a6 之后走 d6。马上走 d4 可能丢象，所以要先走 c3。' },
      from: 8,
      moves: [
        ...MORPHY,
        m('d6', 'Holds e5. It also sets the Noah’s Ark trap.', '保护 e5，同时布下“诺亚方舟”陷阱。'),
        m('c3', 'First this. After d4 at once, Black trades on d4, and if your queen takes back, c5 and c4 trap the bishop on b3.', '先走这步。马上走 d4，黑方在 d4 兑子，你若用后吃回，c5 接 c4 就把 b3 的象困死。'),
        m('Bd7', 'Breaks the pin on the knight.', '解除对马的牵制。'),
        m('d4', 'Now it is safe: if pawns come off, the c-pawn takes back on d4.', '现在安全了：兑兵之后可以用 c 兵吃回 d4。'),
        m('Nf6', 'Attacks e4.', '攻击 e4。'),
        m('O-O', 'Castle. If Black takes e4, Re1 wins the pawn back.', '易位。黑方若吃 e4，Re1 可以把兵拿回来。'),
        m('Be7', 'Gets ready to castle.', '准备易位。'),
        m('Re1', 'Holds e4. You have the big centre you wanted.', '守住 e4，你得到了想要的大中心。'),
      ],
    },
    {
      id: 'steinitz',
      name: { en: 'Old Steinitz (win a pawn)', zh: '老斯坦尼茨（赢一兵）' },
      intro: { en: 'Black plays d6 at once. Simple moves set the Tarrasch trap: if Black castles too soon, e5 falls.', zh: '黑方立刻走 d6。正常出子就布下塔拉什陷阱：黑方易位太早，e5 就丢了。' },
      from: 6,
      moves: [
        ...SPANISH,
        m('d6', 'Holds e5, but pins the knight to its own king.', '保护 e5，但马被牵制在自己的王前。'),
        m('d4', 'Hits e5 while the knight is pinned. There is no b5 here, so your bishop is safe.', '趁马被牵制攻击 e5。这里黑方没有 b5，你的象是安全的。'),
        m('Bd7', 'Breaks the pin.', '解除牵制。'),
        m('Nc3', 'Develops and holds e4.', '出子，守住 e4。'),
        m('Nf6', 'Develops and looks at e4.', '出子，盯住 e4。'),
        m('O-O', 'King safe, rook ready.', '王安全了，车也准备好了。'),
        m('Be7', 'Wants to castle.', '想要易位。'),
        m('Re1', 'Defends e4 again. Now e5 is a real target.', '再保护一次 e4，现在 e5 真的成了目标。'),
        m('O-O', 'Looks natural, but it is the mistake. Black had to take on d4 first.', '看着很自然，其实是错着。黑方必须先吃 d4。'),
        m('Bxc6', 'Removes a defender of e5.', '吃掉保护 e5 的子。'),
        m('Bxc6', 'Black takes back and attacks e4.', '黑方吃回，并攻击 e4。'),
        m('dxe5', 'Opens the d-file.', '打开 d 线。'),
        m('dxe5', 'Black takes back.', '黑方吃回。'),
        m('Qxd8', 'Trade queens. After that nothing defends e5 any more.', '兑后，之后就没有子保护 e5 了。'),
        m('Raxd8', 'Black takes back.', '黑方吃回。'),
        m('Nxe5', 'You are a pawn up. If Black takes e4 back, your rook on that file makes it cost more.', '你多一兵。黑方若去吃 e4，e 线上的车会让他损失更多。'),
      ],
    },
    {
      id: 'classical',
      name: { en: 'Classical Defence', zh: '古典防御' },
      intro: { en: 'Black puts the bishop on c5. Build the centre with c3 and d4, and win time by attacking it.', zh: '黑方把象放到 c5。用 c3、d4 建中心，顺便打象抢时间。' },
      from: 6,
      moves: [
        ...SPANISH,
        m('Bc5', 'Black aims at f2.', '黑方瞄准 f2。'),
        m('c3', 'Prepares d4, which will hit that bishop.', '准备 d4，到时正好打到这只象。'),
        m('Nf6', 'Attacks e4.', '攻击 e4。'),
        m('d4', 'Take the centre and hit the bishop.', '占中心，同时打象。'),
        m('exd4', 'Black takes.', '黑方吃兵。'),
        m('e5', 'Don’t take back yet. Hit the knight first.', '先别吃回，先赶马。'),
        m('Nd5', 'The knight goes to the centre.', '马跳到中心。'),
        m('O-O', 'King safe. The pawn on d4 will not run away.', '王先安全，d4 的兵跑不掉。'),
        m('O-O', 'Black castles.', '黑方易位。'),
        m('cxd4', 'Now take it, and hit the bishop again.', '现在吃回，又打到了象。'),
        m('Bb6', 'The bishop steps back.', '象退开。'),
        m('Bc4', 'Hits the knight on d5. Black’s pieces keep moving back and you are much better.', '攻击 d5 的马。黑子一直在后退，你优势很大。'),
      ],
    },
    {
      id: 'bird',
      name: { en: 'Bird’s Defence', zh: '伯德防御' },
      intro: { en: 'Black jumps to d4 with the knight. Trade it, castle, and push your f-pawn.', zh: '黑方把马跳到 d4。兑掉它，易位，然后推 f 兵。' },
      from: 6,
      moves: [
        ...SPANISH,
        m('Nd4', 'Black attacks your bishop with a knight that has already moved.', '黑方用已经走过的马来打你的象。'),
        m('Nxd4', 'Trade it. Black used two moves on that knight.', '兑掉它，黑方在这只马上花了两步。'),
        m('exd4', 'Black’s pawn leaves e5, so your e-pawn has nothing in its way.', '黑兵离开 e5，你的 e 兵前面没有阻挡了。'),
        m('O-O', 'You are ahead: castled while Black has no pieces out.', '你领先了：你已易位，黑方一个子都没出。'),
        m('Bc5', 'Defends d4.', '保护 d4。'),
        m('d3', 'Holds e4 and opens your other bishop.', '守住 e4，放出另一只象。'),
        m('c6', 'Asks the bishop to move.', '赶你的象。'),
        m('Ba4', 'Steps back and stays useful: it makes d5 harder for Black.', '退一步仍然有用：黑方走 d5 会更难。'),
        m('Ne7', 'Develops.', '出子。'),
        m('f4', 'The plan: f5 next, and your rook and pawns go at the black king.', '计划来了：接着 f5，车和兵一起冲向黑王。'),
      ],
    },
    {
      id: 'schliemann',
      name: { en: 'Schliemann Gambit', zh: '施里曼弃兵' },
      intro: { en: 'Black attacks with f5. Stay calm with d3, open the f-file and use the holes near the king.', zh: '黑方用 f5 抢攻。用 d3 稳住，再利用黑王旁边的漏洞。' },
      from: 6,
      moves: [
        ...SPANISH,
        m('f5', 'Sharp: Black hits e4 but opens lines to the black king.', '很凶：攻击 e4，但也打开了通向黑王的线。'),
        m('d3', 'Hold e4 with a pawn. No risk, and f5 now looks loose.', '用兵守住 e4，没有风险，f5 反而显得松散。'),
        m('fxe4', 'Black opens the f-file.', '黑方打开 f 线。'),
        m('dxe4', 'Take back. Your queen now sees down the d-file.', '吃回，后也看到了 d 线。'),
        m('Nf6', 'Develops and attacks e4.', '出子并攻击 e4。'),
        m('O-O', 'King safe first. The black king is still in the middle, and the f5 pawn no longer covers it.', '王先安全。黑王还在中间，f 兵也不再替它挡着了。'),
        m('Bc5', 'Aims at f2.', '瞄准 f2。'),
        m('Qd3', 'Defends e4 and gets ready for Qc4.', '保护 e4，并准备 Qc4。'),
        m('d6', 'Holds e5.', '保护 e5。'),
        m('Qc4', 'Stops Black from castling and piles up on the pinned knight on c6.', '不让黑方易位，并加大对 c6 被牵制的马的压力。'),
      ],
    },
  ],
}

const CARO_KANN: Course = {
  id: 'caro-kann',
  side: 'b',
  name: { en: 'Caro-Kann', zh: '卡罗-卡恩防御' },
  idea: {
    en: 'Play c6 and d5, bring the light bishop out before e6, then hit White’s centre with c5.',
    zh: '走 c6 和 d5，在 e6 之前先出白格象，再用 c5 攻击白方中心。',
  },
  lines: [
    {
      id: 'advance',
      name: { en: 'Advance Variation', zh: '推进变例' },
      intro: { en: 'White pushes e5. The one you will meet most: bishop out, e6, then hit d4 with c5.', zh: '白方推进 e5，这是最常遇到的：先出象，走 e6，再用 c5 打 d4。' },
      from: 5,
      moves: [
        ...ADVANCE,
        m('Nf3', 'White develops calmly.', '白方稳稳出子。'),
        m('e6', 'Now this is fine: the bishop is already outside the pawns.', '现在可以走了：象已经在兵链外面。'),
        m('Be2', 'White gets ready to castle.', '白方准备易位。'),
        m('c5', 'Your main weapon: it hits d4, the pawn that holds up e5.', '你的主要武器：攻击 d4，它是 e5 的支撑。'),
        m('Be3', 'White backs up d4.', '白方保护 d4。'),
        m('cxd4', 'Trade it. White’s pawn on e5 loses its support.', '兑掉它，白方的 e5 兵就没有支撑了。'),
        m('Nxd4', 'The knight takes back and looks at your bishop.', '马吃回，并盯住你的象。'),
        m('Ne7', 'Covers f5. If White takes the bishop, your knight takes back.', '保护 f5。白方若吃象，就用马吃回。'),
        m('O-O', 'White castles.', '白方易位。'),
        m('Nbc6', 'Attacks d4 and e5 at once. You are developed and White has pawns to look after.', '同时攻击 d4 和 e5。你出子顺利，白方却要照看弱兵。'),
      ],
    },
    {
      id: 'classical',
      name: { en: 'Classical Variation', zh: '古典变例' },
      intro: { en: 'White defends e4 with the knight. Take, develop the bishop with a threat, and stay solid.', zh: '白方用马保护 e4。吃掉它，出象时带着威胁，然后稳稳防守。' },
      from: 5,
      moves: [
        ...CARO_D5,
        m('Nc3', 'White defends e4.', '白方保护 e4。'),
        m('dxe4', 'Take. White’s big centre becomes one pawn.', '吃掉它，白方的大中心只剩一个兵。'),
        m('Nxe4', 'The knight takes back.', '马吃回。'),
        m('Bf5', 'Bishop out with a threat on the knight.', '出象，同时攻击马。'),
        m('Ng3', 'The knight attacks your bishop back.', '马反过来攻击你的象。'),
        m('Bg6', 'Keep it. It stays on its best diagonal.', '保留它，象还在最好的斜线上。'),
        m('h4', 'White wants h5, to chase the bishop with no good square left.', '白方想走 h5 赶象，让它没有好格可去。'),
        m('h6', 'Makes the bishop a home on h7. Never skip this one.', '给象在 h7 安个家，这步千万不能漏。'),
        m('Nf3', 'Heads for e5.', '准备去 e5。'),
        m('Nd7', 'Covers e5, so the knight can’t settle there.', '看住 e5，不让白马站稳。'),
        m('h5', 'White takes space.', '白方占空间。'),
        m('Bh7', 'Home, and safe.', '回家，很安全。'),
        m('Bd3', 'White offers to trade the bishop that annoys most.', '白方想兑掉这只最讨厌的象。'),
        m('Bxd3', 'Trade. Fewer pieces make a tight position easier to play.', '兑掉。子少了，紧凑的局面更好下。'),
        m('Qxd3', 'White takes back.', '白方吃回。'),
        m('e6', 'Solid, and it opens your other bishop.', '很稳，还放出了另一只象。'),
        m('Bd2', 'White prepares to castle long.', '白方准备长易位。'),
        m('Ngf6', 'Develop. Next come Be7, castling and c5.', '出子，接下来是 Be7、易位和 c5。'),
      ],
    },
    {
      id: 'exchange',
      name: { en: 'Exchange Variation', zh: '兑换变例' },
      intro: { en: 'White trades on d5. Get the light bishop to g4 before you play e6.', zh: '白方在 d5 兑兵。先把白格象出到 g4，再走 e6。' },
      from: 5,
      moves: [
        ...EXCHANGE,
        m('Bd3', 'Keeps your bishop off f5.', '不让你的象到 f5。'),
        m('Nc6', 'Develops and attacks d4.', '出子并攻击 d4。'),
        m('c3', 'White defends d4.', '白方保护 d4。'),
        m('Nf6', 'Develops, and makes g4 a good square for the bishop.', '出子，也让 g4 成为象的好位置。'),
        m('Bf4', 'White takes a good diagonal.', '白方占住好斜线。'),
        m('Bg4', 'Out it comes, before e6.', '在 e6 之前先把象出来。'),
        m('Qb3', 'White hits b7, which the bishop left behind.', '白方攻击象离开后的 b7。'),
        m('Qd7', 'Covers b7 and keeps everything together.', '保护 b7，阵形也连在一起。'),
        m('Nd2', 'White develops.', '白方出子。'),
        m('e6', 'Now it is time: the bishop is out, so this shuts nothing in.', '时机到了：象已经出去，什么也不会被关住。'),
        m('Ngf3', 'White develops the last knight.', '白方出最后一只马。'),
        m('Bxf3', 'Trade it before h3 or Ne5 makes trouble.', '在 h3 或 Ne5 找麻烦之前兑掉。'),
        m('Nxf3', 'White takes back.', '白方吃回。'),
        m('Bd6', 'Trade White’s good bishop too. Then castle, and push the b-pawn.', '把白方的好象也兑掉，然后易位，推进 b 兵。'),
      ],
    },
    {
      id: 'panov',
      name: { en: 'Panov Attack', zh: '帕诺夫进攻' },
      intro: { en: 'White trades, then hits d5 with c4. White will have a lone pawn on d4: block it and attack it.', zh: '白方兑兵后用 c4 打 d5。白方会留下 d4 孤兵：挡住它，再攻击它。' },
      from: 7,
      moves: [
        ...EXCHANGE,
        m('c4', 'White attacks d5 and wants an open game.', '白方攻击 d5，想要开放的局面。'),
        m('Nf6', 'Develops and defends d5.', '出子并保护 d5。'),
        m('Nc3', 'Attacks d5 again.', '再次攻击 d5。'),
        m('e6', 'Defends d5 once more. Here a solid centre matters more than the bishop.', '再保护一次 d5。这里稳固的中心比象更重要。'),
        m('Nf3', 'White develops.', '白方出子。'),
        m('Bb4', 'Pins the knight that attacks d5.', '牵制攻击 d5 的马。'),
        m('cxd5', 'White trades and is left with a lone pawn on d4.', '白方兑兵，留下 d4 孤兵。'),
        m('Nxd5', 'The knight blocks that pawn for good and hits c3.', '马挡死这个兵，同时攻击 c3。'),
        m('Bd2', 'White breaks the pin.', '白方解除牵制。'),
        m('Nc6', 'Develops and attacks the lone pawn.', '出子并攻击孤兵。'),
        m('Bd3', 'White gets ready to castle.', '白方准备易位。'),
        m('O-O', 'King safe. The pawn on d4 is your target for the rest of the game.', '王安全了，d4 兵就是你之后一直要打的目标。'),
      ],
    },
    {
      id: 'two-knights',
      name: { en: 'Two Knights', zh: '双马变例' },
      intro: { en: 'White develops both knights and leaves d4 for later. Pin with Bg4 and trade it off.', zh: '白方先出双马，d4 留到后面。用 Bg4 牵制，然后兑掉。' },
      from: 5,
      moves: [
        ...CARO,
        m('Nc3', 'White develops first.', '白方先出子。'),
        m('d5', 'The same plan as always.', '还是一样的计划。'),
        m('Nf3', 'Both knights are out.', '双马都出来了。'),
        m('Bg4', 'Pins the knight. The Classical plan is worse here: after dxe4, Nxe4 and Bf5, White gains time with Ng3, h4 and Ne5.', '牵制马。古典变例的走法在这里不好：dxe4、Nxe4、Bf5 之后，白方用 Ng3、h4、Ne5 抢到时间。'),
        m('h3', 'White asks the bishop.', '白方问象去哪。'),
        m('Bxf3', 'Take it. Going back to h5 runs into g4 and Ne5.', '吃掉。退到 h5 会碰上 g4 和 Ne5。'),
        m('Qxf3', 'White has two bishops, and the queen is out early.', '白方有双象，但后出得早。'),
        m('e6', 'A solid wall. Nothing is shut in, because that bishop is gone.', '一道稳固的墙，那只象已经兑掉，没有子被关住。'),
        m('d3', 'White holds e4.', '白方守住 e4。'),
        m('Nf6', 'Develops and presses on e4.', '出子并压住 e4。'),
        m('Bd2', 'White prepares to castle long.', '白方准备长易位。'),
        m('Nbd7', 'All solid. Your knights are good here, because the position is closed.', '非常稳固。局面封闭，你的马很好用。'),
      ],
    },
    {
      id: 'fantasy',
      name: { en: 'Fantasy Variation (and a trap)', zh: '幻想变例（有陷阱）' },
      intro: { en: 'White holds e4 with f3, which opens the way to the white king. Take, then strike with e5.', zh: '白方用 f3 守 e4，却打开了通向白王的路。先吃，再用 e5 反击。' },
      from: 5,
      moves: [
        ...CARO_D5,
        m('f3', 'White wants to keep a big centre.', '白方想保住大中心。'),
        m('dxe4', 'Take, so the f-pawn has to leave the king.', '吃掉，让 f 兵离开白王。'),
        m('fxe4', 'White takes back.', '白方吃回。'),
        m('e5', 'Strike. If White takes, Qh4+ is strong, and blocking with g3 loses the rook to Qxe4+.', '反击。白方若吃，Qh4+ 很厉害；用 g3 挡，Qxe4+ 就把车抽掉。'),
        m('Nf3', 'White stops that check.', '白方防住这步将军。'),
        m('Bg4', 'Pins the knight that holds d4.', '牵制保护 d4 的马。'),
        m('Bc4', 'White looks at f7.', '白方盯住 f7。'),
        m('Nd7', 'Holds e5 and develops.', '保护 e5，同时出子。'),
        m('O-O', 'White castles and lines up on the f-file.', '白方易位，车对准 f 线。'),
        m('Ngf6', 'Develops, hits e4 and blocks the f-file.', '出子，攻击 e4，也挡住 f 线。'),
        m('c3', 'White backs up d4.', '白方保护 d4。'),
        m('Bd6', 'Holds e5 again and lets you castle.', '再保护 e5，也可以易位了。'),
      ],
    },
    {
      id: 'advance-h4',
      name: { en: 'Advance with h4', zh: '推进变例：h4' },
      intro: { en: 'White goes after your bishop with h4. Answer h5 at once, or the bishop is lost.', zh: '白方用 h4 追你的象。马上走 h5，不然象就丢了。' },
      from: 7,
      moves: [
        ...ADVANCE,
        m('h4', 'White threatens to run the bishop down with g4 and h5.', '白方威胁用 g4 和 h5 把象困死。'),
        m('h5', 'Stops g4. After e6 instead, g4, f3 and h5 win the bishop.', '阻止 g4。如果走 e6，g4、f3、h5 就把象赢走了。'),
        m('Bd3', 'White trades it instead.', '白方改为兑象。'),
        m('Bxd3', 'Fine for you: White’s good bishop goes.', '对你有利：白方的好象没了。'),
        m('Qxd3', 'White takes back.', '白方吃回。'),
        m('e6', 'Solid. White’s pawns stand on dark squares, in the way of the bishop that is left.', '很稳。白兵都在黑格上，挡住了剩下的那只象。'),
        m('Bg5', 'White stops Be7 from being easy.', '白方让你的 Be7 不好走。'),
        m('Qb6', 'Steps out of the bishop’s line and hits b2 and d4. Next is c5.', '离开象的斜线，攻击 b2 和 d4，下一步是 c5。'),
      ],
    },
    {
      id: 'advance-g4',
      name: { en: 'Advance with g4', zh: '推进变例：g4' },
      intro: { en: 'White throws pawns at your bishop. That leaves holes: hit the centre with c5.', zh: '白方用兵冲你的象，自己也留下漏洞：用 c5 打中心。' },
      from: 9,
      moves: [
        ...ADVANCE,
        m('Nc3', 'White prepares g4.', '白方准备 g4。'),
        m('e6', 'Get ready for c5.', '为 c5 做准备。'),
        m('g4', 'White chases the bishop.', '白方赶象。'),
        m('Bg6', 'Step back. White’s king side is now full of holes.', '退一步，白方王翼已经都是漏洞。'),
        m('Nge2', 'The knight heads for f4 and the bishop.', '马准备到 f4 打象。'),
        m('c5', 'An attack on the side is answered in the centre.', '侧翼进攻，要在中心反击。'),
        m('Be3', 'White holds d4.', '白方守住 d4。'),
        m('Nc6', 'Another attacker on d4. White’s centre is under fire and the white king has no safe home.', '又一个子攻击 d4。白方中心告急，白王也没有安全的家。'),
      ],
    },
  ],
}

export const COURSES: Course[] = [RUY_LOPEZ, CARO_KANN]
