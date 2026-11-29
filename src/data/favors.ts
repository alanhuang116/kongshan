/**
 * 托事：村里人有求于你的几件事（大小都有，跨人跨地方）。话都是本应用自撰的家常，不是古书里的。
 *
 * 每件事写清楚：谁托的、什么时候会提、怎么算做成、做成了回什么礼、画面下方轻轻提一句什么。
 * 怎么算做成（goal.kind）：
 *   bring —— 把行囊里的某样东西带给他（任一样即可）
 *   fetch —— 先到另一个人那里讨来一样东西，再带给托事的人
 *   act   —— 去做一件事（认北斗、守网……），做完回来跟他说一声
 *   tell  —— 去跟另一个人带句话（或叫个人回家），回来说一声
 *   hen   —— 乙家走散的母鸡：找着了抱回乙家门前放下（「抱鸡」「放鸡」是生灵那一路的事），回来说一声
 *   now   —— 当场就办（替人读一封信）
 * 话里的「{某人的 id}」显示时换成那人的名字（王大、老刘……）；「{你}」换成说这句话的那个人此刻怎么叫你（看情分，看你是男客女客），
 * 「{他|她}」这样用「|」隔开的一对，男客取前一半、女客取后一半。你是外乡来的客人：草堂是邵先生的，他出门访友，托你照看。
 * 用到别处的人、事、东西的，写在 needs 里：那些不在时，这件事就不提（不报错）。
 * 逻辑在 src/world/acts/favor.ts；这里只有话与条件。
 */

export type FavorGoal =
  | { kind: 'bring'; items: string[]; n?: number }
  | { kind: 'fetch'; at: string; item: string; n: number; /** 你对那人说的（签上的字） */ ask: string; /** 那人答的 */ reply: string }
  | { kind: 'act'; acts: string[]; night?: boolean; /** 至少做了几秒（那件事自己说做完了也算） */ secs?: number; /** 回来跟托事的人说的（签上的字） */ report: string }
  | { kind: 'tell'; to: string; ask: string; reply: string; report: string }
  | { kind: 'hen'; report: string }
  | { kind: 'now'; /** 当场办的那件事的内容（读信：信上的话） */ text: string };

export interface FavorDef {
  id: string;
  /** 谁托的（村人的 id） */
  from: string;
  /** 村人簿上怎么写这件事（几个字） */
  name: string;
  /** 情分到了几分他才托（1 初识 2 相熟 3 相得 4 知交；默认 1） */
  bond?: number;
  /** 他什么时候会提：哪几季、几点到几点、要不要晴天、他此刻在做哪几件事（日程里事的名字） */
  when?: { seasons?: string[]; from?: number; to?: number; fair?: boolean; acts?: string[] };
  /** 你问「可要帮手？」时，他说的 */
  ask: string;
  /** 答应、推辞的签（不给就是「好，我去」「改日吧」） */
  yes?: string; no?: string;
  /** 答应了他说的、推辞了他说的 */
  ok: string; nope: string;
  goal: FavorGoal;
  /** 交东西时签上的字（bring、fetch 用） */
  hand?: string;
  /** 办成了，他说的谢 */
  thanks: string;
  /** 回礼（行囊里添的） */
  gift?: Array<{ item: string; n: number }>;
  /** 画面下方的提示：接下时、东西带上了 / 半路上那一步做完时、办成了 */
  note: { on: string; got?: string; half?: string; done: string };
  /** 要用到的别处的东西：这些人、这几件事（id 或前缀）、这些物品都在，他才提 */
  needs?: { npcs?: string[]; acts?: string[]; items?: string[] };
}

export const FAVORS: FavorDef[] = [
  {
    id: 'tea', from: 'elder', name: '给槐树下的{elder}端一碗热茶',
    when: { from: 8, to: 14, fair: true, acts: ['sit'] },
    ask: '老汉嘴里没味。都说邵先生草堂的茶香，{你}几时端一碗来？',
    yes: '这就去煮', no: '改日吧',
    ok: '不忙，不忙。老汉就坐在这凳上，跑不了。',
    nope: '不妨事，老汉再晒会儿日头。',
    goal: { kind: 'bring', items: ['tea'] },
    hand: '茶来了，趁热',
    thanks: '烫，先吹吹……好茶！想当年……罢了，先喝。{你}有心，这捧枣拿着。',
    gift: [{ item: 'jujube', n: 1 }],
    note: { on: '去草堂煮茶，端一碗给槐树下的{elder}', got: '茶有了，给槐树下的{elder}送去', done: '{elder}念着你的好' },
    needs: { npcs: ['elder'], acts: ['tea'] },
  },
  {
    id: 'stars', from: 'teacher', name: '夜里给孩子们讲星星',
    when: { from: 6.8, to: 17 },
    ask: '学童天天追着我问星名，我也认不全。{你}出门在外，想必认得几颗。哪晚得空，到桥头给他们讲讲可好？',
    yes: '今晚就去', no: '过几日吧',
    ok: '甚好！黄昏时{kid1}总在石桥上等星星，{你}到那里便是。',
    nope: '不急，我先翻翻书，等{你}得空。',
    goal: { kind: 'act', acts: ['stars', 'dipper'], night: true, secs: 20, report: '星星讲过了' },
    thanks: '我听说了。{kid1}见人就比划，勺子把儿朝哪边，他倒教起我来了。',
    note: { on: '晴夜里，到溪桥南头认北斗、讲星星', half: '星星讲过了，去跟{teacher}说一声', done: '{teacher}念着你的好' },
    needs: { npcs: ['teacher'] },
  },
  {
    id: 'wood', from: 'carpenter1', name: '替修桥的{carpenter1}讨一捆柴',
    when: { from: 7.5, to: 17.4, fair: true, acts: ['work', 'lunch'] },
    ask: '熬胶的火要灭了，柴没带够。{woodcutter}后晌在渡口歇脚，{你}替我讨一捆来？',
    yes: '我去讨', no: '今日不顺路',
    ok: '劳烦。要干柴，湿的熬不开胶。你开口，他就给。',
    nope: '那先烧刨花，火小些，将就着熬。',
    goal: { kind: 'fetch', at: 'woodcutter', item: 'firewood', n: 1, ask: '{carpenter1}托我讨捆柴', reply: '修桥用的？拿去！这捆最干，{你}扛稳喽！' },
    hand: '柴讨来了',
    thanks: '干透了，好，这锅胶有救了。这支竹哨拿着，吹口我修过三遍。',
    gift: [{ item: 'whistle', n: 1 }],
    note: { on: '后晌到渡口，向歇脚的{woodcutter}讨一捆柴', half: '柴讨来了，给修桥的{carpenter1}送去', done: '{carpenter1}念着你的好' },
    needs: { npcs: ['carpenter1', 'woodcutter'] },
  },
  {
    id: 'candy', from: 'peddler', name: '拿一升新粮换{peddler}的饴糖',
    when: { from: 14.4, to: 16.6, fair: true },
    ask: '{你}那两畦地，打下新粮没有？麦、米、豆都成，一升换三块饴糖！看邵先生的面子，城里可没这个价。',
    yes: '回头拿来', no: '眼下没有',
    ok: '好嘞！我天天这时候在茶亭歇脚，专等{你}来。',
    nope: '不打紧，不打紧！糖给您留着。',
    goal: { kind: 'bring', items: ['wheat', 'millet', 'flour', 'bean'] },
    hand: '新粮带来了',
    thanks: '好粮！这三块饴糖，{你}收好喽，孩子们闻着味儿就来！',
    gift: [{ item: 'candy', n: 3 }],
    note: { on: '带一升新粮到茶亭，换{peddler}三块饴糖', got: '新粮有了，到茶亭找{peddler}', done: '{peddler}念着你的好' },
    needs: { npcs: ['peddler'] },
  },
  {
    id: 'girl', from: 'swinger', name: '给{swinger}一块糖',
    when: { from: 8.4, to: 17.2, fair: true },
    ask: '{你}……货郎的糖，哥哥们都吃过。我没有钱。',
    yes: '我去给你找', no: '下回吧',
    ok: '真的？我在这儿等，不走开。',
    nope: '嗯……我再坐坐。',
    goal: { kind: 'bring', items: ['candy'] },
    hand: '给，一块糖',
    thanks: '甜的！{你}，花给你，篱笆边摘的。',
    gift: [{ item: 'flower', n: 1 }],
    note: { on: '寻一块饴糖，给赵家的{swinger}', got: '饴糖有了，去秋千边、丁家檐下找{swinger}', done: '{swinger}念着你的好' },
    needs: { npcs: ['swinger'] },
  },
  {
    id: 'water', from: 'farmer', name: '给田里的{farmer}送水',
    when: { seasons: ['summer', 'autumn'], from: 13, to: 17.5, fair: true, acts: ['reap', 'thresh', 'plough', 'hoe'] },
    ask: '罐子空了，嗓子冒烟……{你}要是回去，捎点水来？茶也成。',
    yes: '这就去', no: '一时走不开',
    ok: '成。俺就在这地里。',
    nope: '不碍事，俺挨到日头落。',
    goal: { kind: 'bring', items: ['water', 'tea'] },
    hand: '喝的来了',
    thanks: '嗬……活过来了。地头篮里有两个煮鸡蛋，{你}揣上。',
    gift: [{ item: 'egg', n: 2 }],
    note: { on: '给田里的{farmer}送一桶水，或一碗茶', got: '喝的有了，给田里的{farmer}送去', done: '{farmer}念着你的好' },
    needs: { npcs: ['farmer'] },
  },
  {
    id: 'fish', from: 'keeper', name: '替{keeper}向{fisher}要两尾鱼',
    bond: 2,
    when: { from: 9.5, to: 17 },
    ask: '今晚有两桌客，下酒只有豆子，拿不出手。劳{你}去趟渡口，替小店跟{fisher}要两尾鲜鱼？',
    yes: '我去说', no: '今日不往那边',
    ok: '只说记在小店账上，他晓得的。',
    nope: '不妨事，那就煮豆子，客官们好说话。',
    goal: { kind: 'fetch', at: 'fisher', item: 'fish', n: 2, ask: '{keeper}托我要两尾鱼', reply: '刚起的，还摆尾呢。两尾，记他账上。' },
    hand: '鱼拿来了',
    thanks: '哟，还蹦着呢！这壶是今年的新酒，{你}拿去喝，不记账。',
    gift: [{ item: 'wine', n: 1 }],
    note: { on: '到渡口找{fisher}，替{keeper}要两尾鱼', half: '两尾鱼有了，给酒家的{keeper}送去', done: '{keeper}念着你的好' },
    needs: { npcs: ['keeper', 'fisher'] },
  },
  {
    id: 'home', from: 'farmwife', name: '叫贪玩的{kid1}早些回家',
    when: { from: 13.4, to: 17.6 },
    ask: '我家{kid1}哟，放了学便不着家，天擦黑才回，饭菜都凉透了！{你}见着他，喊他早些回来吃饭！',
    yes: '见着就说', no: '怕是碰不上',
    ok: '他就听{你}的！我喊破嗓子也没用！',
    nope: '也是，那小子跑起来，兔子都撵不上！',
    goal: { kind: 'tell', to: 'kid1', ask: '你娘叫你早些回家', reply: '知道啦！为啥天没黑就得回？我再看一会儿水，就一会儿！', report: '话带到了' },
    thanks: '可算回来了，鞋上全是泥！{你}快拿着，菜地里刚拔的青菜，回去下面吃！',
    gift: [{ item: 'greens', n: 1 }],
    note: { on: '寻着王家的{kid1}，叫他早些回家', half: '话带到了，回去跟{farmwife}说一声', done: '{farmwife}念着你的好' },
    needs: { npcs: ['farmwife', 'kid1'] },
  },
  {
    id: 'letter', from: 'tofu', name: '替{tofu}念一封信',
    when: { from: 8.5, to: 16.4 },
    ask: '城里捎来封信，我娘家兄弟写的！我认不得几个字，{你}给念念？',
    yes: '拿来我看', no: '等会儿再念',
    ok: '{你}念！大声些，我听着！',
    nope: '成，我先揣怀里，丢不了！',
    goal: { kind: 'now', text: '信上写着：姐姐、姐夫安好。城里米价平，铺里活计不重，东家待人宽厚。开春得空便回来看你们，给{miller}捎一顶毡帽。勿念。' },
    thanks: '都好就好，都好就好！{你}，今早点的豆腐，嫩着呢，拿一块走！',
    gift: [{ item: 'tofu', n: 1 }],
    note: { on: '替{tofu}念信', done: '{tofu}念着你的好' },
    needs: { npcs: ['tofu'] },
  },
  {
    id: 'net', from: 'fisher', name: '替{fisher}守一会儿渔网',
    bond: 2,
    when: { acts: ['fish'], fair: true },
    ask: '岸上晒着网，前日叫狗拖下水一回。{你}若不忙，去网架边替我守一会儿？',
    yes: '我去守着', no: '一会儿还有事',
    ok: '一会儿就成。看看水，看看鹭鸶。',
    nope: '那我隔一阵，回头望一眼。',
    goal: { kind: 'act', acts: ['favor:net'], secs: 25, report: '网好好的' },
    thanks: '一根线也没少。今早网的鱼，{你}拎一尾回去熬汤。',
    gift: [{ item: 'fish', n: 1 }],
    note: { on: '到渡口岸上的晒网架边，替{fisher}守一会儿网', half: '网守过了，跟{fisher}说一声', done: '{fisher}念着你的好' },
    needs: { npcs: ['fisher'] },
  },
  {
    id: 'verse', from: 'teller', name: '念两句诗给说书的{teller}听',
    when: { seasons: ['spring', 'summer', 'autumn'], fair: true, acts: ['tell'] },
    ask: '我眼睛不中用，耳朵还灵。听说{你}在草堂书案上写字，可否抄两句好诗，念来我听？我编进书里，说与众人。',
    yes: '写好了念给你', no: '我念得不好',
    ok: '{你}写好了便来，我夜夜在这槐树下。',
    nope: '{你}过谦了。几时写好，几时来念。',
    goal: { kind: 'bring', items: ['poem'] },
    hand: '念给你听',
    thanks: '好，好！明晚开书，先念这两句，再说正书。',
    note: { on: '在草堂书案上写两句，夜里到槐树下念给{teller}听', got: '带着诗笺，夜里去槐树下找{teller}', done: '{teller}念着你的好' },
    needs: { npcs: ['teller'], acts: ['book'] },
  },
  {
    id: 'hen', from: 'neighbor', name: '寻回{neighbor}走散的母鸡',
    when: { from: 6.4, to: 16, fair: true },
    ask: '我家那只芦花母鸡又溜了，准是钻进竹林、桑园里去了。{你}走动时，帮我留个神？',
    yes: '我去找找', no: '怕是找不着',
    ok: '它认生，抱的时候手轻些。找着了，放回我家门前就成。',
    nope: '也是，它野惯了，天黑自个儿认得门。',
    goal: { kind: 'hen', report: '鸡送回来了' },
    thanks: '就是它，又胖了一圈！{你}拿着，这两个蛋是它下的！',
    gift: [{ item: 'egg', n: 2 }],
    note: { on: '{neighbor}家的芦花母鸡走散了，寻着便抱回乙家门前', half: '母鸡送回去了，跟{neighbor}说一声', done: '{neighbor}念着你的好' },
    needs: { npcs: ['neighbor'] },
  },
];

/** 说话、托事里用到的新东西（行囊里登记的）：回礼、熟人回赠的 */
export const FAVOR_ITEMS = [
  { id: 'whistle', name: '竹哨', unit: '支', kind: 'gift' as const, note: '赵家削的竹哨，一吹就响。' },
  { id: 'bun', name: '麦馍', unit: '个', kind: 'food' as const, note: '新麦蒸的馍，还热着。' },
  { id: 'tofu', name: '豆腐', unit: '块', kind: 'food' as const, note: '孙嫂天不亮点的豆腐，嫩。' },
  { id: 'bowl', name: '陶碗', unit: '只', kind: 'gift' as const, note: '陶大窑里的粗碗，敲着清亮。' },
];
