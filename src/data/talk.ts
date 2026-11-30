/**
 * 这地方的人说的话，和界面上要用的几句。
 *
 * LINES、WORDS 是本应用自己写的（自撰），不是古书里的话，界面上不要配书名号、不要署古人的名。
 * 只有 YUQIAO 是古书原文：《渔樵问对》里可以拿来当渔樵对话的几段短问答，逐句核对过，见 docs/SOURCES.md。
 * 这里没有占卜，谁也不替人断吉凶。
 */

export interface Line {
  id: string;
  /**
   * farmer 农夫 · picker 采桑女 · kid 童子 · elder 老翁 · teacher 塾师 · carpenter 木匠 · fisher 渔者 · woodcutter 樵者 · neighbor 邻人 ·
   * washer 浣衣女（溪边）· herdboy 牧童（牛背上，带一支笛）· keeper 酒家掌柜 · peddler 货郎 · miller 水碓旁舂米的人 ·
   * guest 客（邵先生的朋友，来访时坐在院里石桌旁）
   */
  who: 'farmer' | 'picker' | 'kid' | 'elder' | 'teacher' | 'carpenter' | 'fisher' | 'woodcutter' | 'neighbor' | 'washer' | 'herdboy' | 'keeper' | 'peddler' | 'miller' | 'guest';
  /** 可无：只在这些时令/时辰说（spring summer autumn winter dawn noon dusk night rain snow）。写了几个的，合乎其中一个就可以说 */
  when?: string[];
  text: string;
  /** 可无：你接的一句。只有 guest 的话配了；text 也单独成句。话里的「{你}」换成他此刻怎么叫你（acts/favor.ts 的 fill） */
  reply?: string;
}

/**
 * 招呼、手里的活、天时、家常。全部自撰，每句不超过 30 字。
 * 最初的九人每人 6–10 句；后来添的五人（浣衣女、牧童、掌柜、货郎、舂米人）每人 5–8 句；客 8–10 句。
 * 只有「客」的对话里引了古书：引的部分用「」标出，都是 shaoyong.ts 里核对过的原文；「」以外是本应用的话。
 */
export const LINES: Line[] = [
  // —— 农夫 ——
  { id: 'farmer-1', who: 'farmer', when: ['dawn'], text: '{你}早。赶早干一气，晌午好歇。' },
  { id: 'farmer-2', who: 'farmer', text: '问收成？没进仓，俺不敢说。' },
  { id: 'farmer-3', who: 'farmer', when: ['spring'], text: '地正润，赶着耕。再晾两天就干了。' },
  { id: 'farmer-4', who: 'farmer', when: ['summer'], text: '麦子黄了，芒扎人，别往里走。' },
  { id: 'farmer-5', who: 'farmer', when: ['autumn'], text: '谷穗一沉，雀儿天天来。' },
  { id: 'farmer-6', who: 'farmer', when: ['winter'], text: '地冻硬了，锄头下不去。' },
  { id: 'farmer-7', who: 'farmer', when: ['rain'], text: '下透了，地就松。雨停了，俺去看看。' },
  { id: 'farmer-8', who: 'farmer', when: ['dusk'], text: '日头落了。收工，吃饭。{你}也回吧。' },
  { id: 'farmer-9', who: 'farmer', text: '这块地俺爹种过。往后，给俺家小子。' },
  // —— 采桑女 ——
  { id: 'picker-1', who: 'picker', when: ['dawn'], text: '得等露水干。湿叶子，蚕吃了闹病。' },
  { id: 'picker-2', who: 'picker', when: ['spring'], text: '蚕还小，叶子得切细了喂。' },
  { id: 'picker-3', who: 'picker', text: '{你}让一让，筐满了，沉。' },
  { id: 'picker-4', who: 'picker', when: ['summer'], text: '桑椹结得密，孩子们嘴都吃紫了。' },
  { id: 'picker-5', who: 'picker', when: ['summer'], text: '收了茧就缫丝，夜里点着灯赶。' },
  { id: 'picker-6', who: 'picker', when: ['autumn'], text: '桑叶黄了。枝子剪过，明年发得旺。' },
  { id: 'picker-7', who: 'picker', when: ['rain'], text: '下雨不采叶，理理丝。' },
  { id: 'picker-8', who: 'picker', text: '一筐叶，蚕一夜就吃光，听着像下小雨。' },
  // —— 童子 ——
  { id: 'kid-1', who: 'kid', when: ['night'], text: '{你}，那颗最亮的是什么星？' },
  { id: 'kid-2', who: 'kid', when: ['night'], text: '勺子星的把儿，今晚指着哪边？' },
  { id: 'kid-3', who: 'kid', text: '我会数数！一、二、三……十！还要数么？' },
  { id: 'kid-4', who: 'kid', when: ['summer'], text: '{你}听！我捉的蝈蝈，叫得可响了。' },
  { id: 'kid-5', who: 'kid', when: ['autumn'], text: '最高那个柿子红了，{你}够得着么？' },
  { id: 'kid-6', who: 'kid', when: ['snow'], text: '下雪了！{你}快接一片，别化了！' },
  { id: 'kid-7', who: 'kid', when: ['dawn'], text: '{你}，露水是打哪儿来的？' },
  { id: 'kid-8', who: 'kid', when: ['dusk'], text: '我娘该喊我吃饭了。……再玩一会儿。' },
  { id: 'kid-9', who: 'kid', text: '邵先生的小车，让我推一回，就一回！' },
  // —— 老翁 ——
  { id: 'elder-1', who: 'elder', when: ['noon'], text: '日头正好，晒晒背，舒坦。' },
  { id: 'elder-2', who: 'elder', text: '老汉七十多了，就数今年花好。年年都这么说。' },
  { id: 'elder-3', who: 'elder', text: '如今打个盹，日头就偏西了。从前不这样。' },
  { id: 'elder-4', who: 'elder', text: '邵先生那小车一响，老汉闭着眼也听得出。' },
  { id: 'elder-5', who: 'elder', when: ['dawn'], text: '人老了觉少，鸡还没叫，老汉先醒了。' },
  { id: 'elder-6', who: 'elder', when: ['snow'], text: '好雪，好雪。下足了，开春不愁。' },
  { id: 'elder-7', who: 'elder', when: ['autumn'], text: '今年雨水匀，仓满了，老汉也多吃半碗。' },
  // —— 塾师 ——
  { id: 'teacher-1', who: 'teacher', text: '学童们识了一百字，不多不少，{你}莫笑。' },
  { id: 'teacher-2', who: 'teacher', text: '最小的那个，写一字，必舔三回笔。' },
  { id: 'teacher-3', who: 'teacher', when: ['spring'], text: '今日天好，早些散学，由他们放纸鸢去。' },
  { id: 'teacher-4', who: 'teacher', when: ['summer'], text: '窗外蝉才一叫，满屋的眼睛便都溜出去了。' },
  { id: 'teacher-5', who: 'teacher', when: ['rain'], text: '雨天书声最齐，只因无处可跑。' },
  { id: 'teacher-6', who: 'teacher', when: ['night'], text: '{你}若得空，来给孩子们讲讲星星。' },
  { id: 'teacher-7', who: 'teacher', when: ['winter'], text: '天冷墨也冻。我定了规矩，先呵手，再落笔。' },
  // —— 木匠 ——
  { id: 'carpenter-1', who: 'carpenter', text: '这根梁是老榆木，压一百年，弯不了一分。' },
  { id: 'carpenter-2', who: 'carpenter', text: '活儿不能赶，赶出来的榫头，一推就晃。' },
  { id: 'carpenter-3', who: 'carpenter', text: '刨花{你}拿些去。拣薄的，引火快。' },
  { id: 'carpenter-4', who: 'carpenter', text: '亭子栏杆松了？晃几分？明日我带家伙来。' },
  { id: 'carpenter-5', who: 'carpenter', text: '邵先生那小车，轴我上过油，转着不晃。' },
  { id: 'carpenter-6', who: 'carpenter', when: ['rain'], text: '木头遇雨就涨。做门留一线缝，多了漏风。' },
  { id: 'carpenter-7', who: 'carpenter', when: ['winter'], text: '天冷胶凝得快，刷上就得合榫。' },
  // —— 渔者 ——
  { id: 'fisher-1', who: 'fisher', text: '水这么清，鱼早看见我了。不碍事。' },
  { id: 'fisher-2', who: 'fisher', text: '问鱼啊？水里这片云，半日没挪窝了。' },
  { id: 'fisher-3', who: 'fisher', text: '这条小，放了。明年兴许又碰上。' },
  { id: 'fisher-4', who: 'fisher', text: '风大，水都皱了。今日不下网，坐坐。' },
  { id: 'fisher-5', who: 'fisher', when: ['spring'], text: '春水涨了，鱼都往上游去。我不去。' },
  { id: 'fisher-6', who: 'fisher', when: ['night'], text: '月亮一上来，水面比白天还亮。' },
  { id: 'fisher-7', who: 'fisher', when: ['winter'], text: '河封了，凿个窟窿也能钓。' },
  // —— 樵者 ——
  { id: 'woodcutter-1', who: 'woodcutter', text: '俺这双脚，走山道比走平地还稳！' },
  { id: 'woodcutter-2', who: 'woodcutter', text: '活树俺不动，专拣枯枝砍。' },
  { id: 'woodcutter-3', who: 'woodcutter', text: '撂下担子歇歇，听他说会儿话。' },
  { id: 'woodcutter-4', who: 'woodcutter', text: '一担柴换一斗米，扛上就走！' },
  { id: 'woodcutter-5', who: 'woodcutter', when: ['rain'], text: '雨一过，蘑菇都冒头了，俺兜了一衣襟！' },
  { id: 'woodcutter-6', who: 'woodcutter', when: ['autumn'], text: '霜一打，满山红透，晃眼！' },
  { id: 'woodcutter-7', who: 'woodcutter', when: ['snow'], text: '雪封了山，俺就在家劈柴。' },
  // —— 邻人 ——
  { id: 'neighbor-1', who: 'neighbor', when: ['dawn'], text: '我家的鸡，又吵着{你}了吧？' },
  { id: 'neighbor-2', who: 'neighbor', text: '新酒开坛了，满院子香。{你}改日来喝一盅。' },
  { id: 'neighbor-3', who: 'neighbor', text: '草堂的门又没关，我替你掩上了。' },
  { id: 'neighbor-4', who: 'neighbor', when: ['summer'], text: '墙头的桃熟了！伸过墙那几枝，{你}只管摘。' },
  { id: 'neighbor-5', who: 'neighbor', when: ['summer'], text: '灶上蒸了新麦馍，快来趁热！' },
  { id: 'neighbor-6', who: 'neighbor', when: ['night'], text: '今晚月亮好，都搬凳子出来，别闷在屋里。' },
  { id: 'neighbor-7', who: 'neighbor', when: ['autumn'], text: '天凉了，{你}快把厚衣裳翻出来。' },
  { id: 'neighbor-8', who: 'neighbor', when: ['winter'], text: '过年的对子还没着落，就等邵先生回来写。' },
  // —— 浣衣女（溪边）——
  { id: 'washer-1', who: 'washer', text: '这水是后山石缝里冒出来的，冬天也不冰手。' },
  { id: 'washer-2', who: 'washer', text: '上游淘米，下游洗衣，弄反了要挨娘骂！' },
  { id: 'washer-3', who: 'washer', text: '{你}的衣裳我顺手捶了，晾在竹竿上。' },
  { id: 'washer-4', who: 'washer', text: '水这么清，一漂就干净，皂角都省了。' },
  { id: 'washer-5', who: 'washer', when: ['spring'], text: '桃花瓣漂下来，沾了一身，我才不抖呢！' },
  { id: 'washer-6', who: 'washer', when: ['summer'], text: '趁早洗，石板还凉着。日头一毒，我就跑！' },
  { id: 'washer-7', who: 'washer', when: ['autumn'], text: '天凉了，湿手叫风一吹，红通通的。' },
  { id: 'washer-8', who: 'washer', when: ['rain'], text: '哎呀，下雨了！我晾的衣裳还没收呢！' },
  // —— 牧童（牛背上，一支笛）——
  { id: 'herdboy-1', who: 'herdboy', text: '牛认得道，俺躺它背上吹笛子。' },
  { id: 'herdboy-2', who: 'herdboy', text: '这笛是俺自己削的，就三个调，牛爱听。' },
  { id: 'herdboy-3', who: 'herdboy', text: '它吃饱就卧下，嚼完才起。俺也跟着躺。' },
  { id: 'herdboy-4', who: 'herdboy', text: '{你}骑不骑？它稳当着哩。' },
  { id: 'herdboy-5', who: 'herdboy', when: ['spring'], text: '草才冒头，它舌头一卷，啃得精光。' },
  { id: 'herdboy-6', who: 'herdboy', when: ['summer'], text: '晌午它泡水里不出来，俺就在树下睡。' },
  { id: 'herdboy-7', who: 'herdboy', when: ['rain'], text: '下雨怕什么，俺有斗笠，牛有皮。' },
  { id: 'herdboy-8', who: 'herdboy', when: ['dusk'], text: '日头压山了。老牛，走，回栏。' },
  // —— 酒家掌柜 ——
  { id: 'keeper-1', who: 'keeper', text: '今年的新酒，入口绵软，{你}赏脸尝一碗？' },
  { id: 'keeper-2', who: 'keeper', text: '不忙给钱，先记着，秋后一总再说。' },
  { id: 'keeper-3', who: 'keeper', text: '邵先生只饮三四杯，微醺便住。{你}也是这个量？' },
  { id: 'keeper-4', who: 'keeper', text: '下酒的只有煮豆、腌菜，怠慢，怠慢。' },
  { id: 'keeper-5', who: 'keeper', when: ['winter'], text: '天冷，酒得热着喝，我给{你}烫一壶去。' },
  { id: 'keeper-6', who: 'keeper', when: ['autumn'], text: '新谷进了门，小店过几日就开酿。' },
  { id: 'keeper-7', who: 'keeper', when: ['rain'], text: '雨还没停，{你}多坐坐，小店不催客。' },
  { id: 'keeper-8', who: 'keeper', when: ['night'], text: '要上门板了。路黑，这盏灯{你}提着。' },
  // —— 货郎 ——
  { id: 'peddler-1', who: 'peddler', text: '瞧一瞧咧！针头线脑、拨浪鼓，麦芽糖甜掉牙！' },
  { id: 'peddler-2', who: 'peddler', text: '我这鼓一摇，满村的孩子都跑来了。' },
  { id: 'peddler-3', who: 'peddler', text: '麦芽糖掰一角，给孩子甜甜嘴，不要钱！' },
  { id: 'peddler-4', who: 'peddler', text: '走了七个村子，就数贵村的水最甜！' },
  { id: 'peddler-5', who: 'peddler', text: '大嫂们要的花线，下回准从城里捎来。' },
  { id: 'peddler-6', who: 'peddler', when: ['rain'], text: '哎哟，雨来了！借个屋檐，歇歇担子。' },
  { id: 'peddler-7', who: 'peddler', when: ['dusk'], text: '天不早了，前村还有十里，明日请早。' },
  { id: 'peddler-8', who: 'peddler', when: ['winter'], text: '年底喽！红纸、灯芯，都是新到的货。' },
  // —— 水碓旁舂米的人 ——
  { id: 'miller-1', who: 'miller', text: '水来碓就动。俺省下力气，好吃饭。' },
  { id: 'miller-2', who: 'miller', text: '舂一石谷得大半天，舂完正赶上饭。' },
  { id: 'miller-3', who: 'miller', text: '糠留着喂猪。猪肥了，过年有肉！' },
  { id: 'miller-4', who: 'miller', text: '{你}听这碓，跟剁馅儿似的。' },
  { id: 'miller-5', who: 'miller', text: '舂好了，俺给{你}扛去，不费事。' },
  { id: 'miller-6', who: 'miller', when: ['rain'], text: '山水大了，碓跳得急，俺去闸一闸。' },
  { id: 'miller-7', who: 'miller', when: ['autumn'], text: '各家都来舂新谷，忙到半夜，光啃冷馍。' },
  { id: 'miller-8', who: 'miller', when: ['winter'], text: '水小了，碓也懒，一天舂不了多少。' },
  // —— 客（坐在石桌旁；不谈升官发财，只谈阴阳消长、四时消息。「」里是核对过的原文）——
  { id: 'guest-1', who: 'guest', text: '今年桃花早开三日，{你}可曾见着？', reply: '见着了。早三日，晚三日，总在这月里。' },
  { id: 'guest-2', who: 'guest', when: ['winter'], text: '已是冬至，这夜该长到头了吧？', reply: '长到头，便转短。邵先生有两句：「一阳初起处，万物未生时。」' },
  { id: 'guest-3', who: 'guest', text: '月亮圆不过两夜，又缺下去了。', reply: '易上说：「日中则昃，月盈则食；天地盈虚，与时消息。」' },
  { id: 'guest-4', who: 'guest', when: ['autumn', 'winter'], text: '叶子落尽，倒看清了树的筋骨。', reply: '你看枝上，已经鼓芽了。「复，其见天地之心乎！」' },
  { id: 'guest-5', who: 'guest', text: '在这院里一坐，不觉便是半日。', reply: '「静处乾坤大，闲中日月长。」茶都凉了两回。' },
  { id: 'guest-6', who: 'guest', text: '城里人问尧夫近来谈些什么，我说，谈天气。', reply: '「寒往则暑来，暑往则寒来。」够谈一辈子。' },
  { id: 'guest-7', who: 'guest', when: ['spring'], text: '雪才化，墙根的草已青了。', reply: '阳气从地下来，先到根，后到梢。' },
  { id: 'guest-8', who: 'guest', when: ['summer'], text: '夏至一过，白日便一天短一线了。', reply: '短到冬至，又一线一线长回来。' },
  { id: 'guest-9', who: 'guest', when: ['night'], text: '斗柄比上月又转过去一些。', reply: '它转它的，我们跟着添减衣裳。' },
  { id: 'guest-10', who: 'guest', text: '「水流任急境常静，花落虽频意自闲。」这两句，我抄去了。', reply: '抄去无妨，溪水和花又不是谁家的。' },
];

/**
 * 《渔樵问对》原文里可以拿来当渔樵对话的几段短问答。q 是樵者问，a 是渔者答（都是原文，标点今加）。
 * 同一段里相连的几问几答按原书次序排在一起，界面可以连着用。
 */
export const YUQIAO: Array<{ q: string; a: string; source: string }> = [
  { q: '鱼可钩取乎？', a: '然。', source: '《渔樵问对》开篇' },
  { q: '钩非饵可乎？', a: '否。', source: '《渔樵问对》开篇' },
  { q: '鱼可生食乎？', a: '烹之可也。', source: '《渔樵问对》' },
  { q: '必吾薪济子之鱼乎？', a: '然。', source: '《渔樵问对》' },
  { q: '火能焚水乎？', a: '火之性，能迎而不能随，故灭。水之体，能随而不能迎，故热。', source: '《渔樵问对》' },
  { q: '圣人既不能传之以言，则六经非言也耶？', a: '时然后言，何言之有？', source: '《渔樵问对》' },
  { q: '何谓我，何谓物？', a: '以我徇物，则我亦物也；以物徇我，则物亦我也。我物皆致，意由是明。', source: '《渔樵问对》（「以我徇物」从《说郛》《性理大全》本）' },
  { q: '天何依？', a: '依乎地。', source: '《渔樵问对》' },
  { q: '地何附？', a: '附乎天。', source: '《渔樵问对》' },
  { q: '然则天地何依何附？', a: '自相依附。天依形，地附气。其形也有涯，其气也无涯。', source: '《渔樵问对》' },
  { q: '子以何道而得鱼？', a: '吾以六物具而得鱼。', source: '《渔樵问对》' },
  { q: '六物具也，岂由天乎？', a: '具六物而得鱼者，人也。具六物而所以得鱼者，非人也。', source: '《渔樵问对》' },
  { q: '樵者未达，请问其方。', a: '六物者，竿也，纶也，浮也，沉也，钩也，饵也。一不具，则鱼不可得。', source: '《渔樵问对》（q 是原书的叙述，不是问话）' },
  { q: '人有祷鬼神而求福者，福可祷而求耶？', a: '语善恶者，人也；祸福者，天也。天道福善而祸淫，鬼神其能违天乎？', source: '《渔樵问对》（「祸福」「其能」从《说郛》《性理大全》本）' },
  { q: '复何以见天地之心乎？', a: '先阳已尽，后阳始生，则天地始生之际，中则当日月始周之际，末则当星辰始终之际。', source: '《渔樵问对》（「始终」《性理大全》本作「终始」）' },
];

/** 渔樵相遇的开头与结尾（原文的叙述），界面可用来起、收这段对话 */
export const YUQIAO_SCENE = {
  open: '渔者垂钓于伊水之上。樵者过之，弛担息肩，坐于磐石之上，而问于渔者。',
  meal: '乃析薪烹鱼而食之，饫而论《易》。',
  close: '樵者曰：「吾闻古有伏羲，今日如睹其面焉。」拜而谢之，及旦而去。',
  source: '《渔樵问对》',
} as const;

/** 《渔樵问对》的来历（一句说明，界面上引用时可附） */
export const YUQIAO_NOTE = '《渔樵问对》一卷，旧题邵雍撰：《宋史》本传把它列在邵雍的著作里，宋人晁公武《郡斋读书志》的一种本子却题张载撰，《四库全书总目》说「未详孰是」，疑是后人摭拾邵子的话编成。书里有大段文字与《皇极经世·观物内篇》相同。';

/** 这地方的几句话（界面上用）：题名、题下一句、印文、入口一句、关于页的几段、如实说明 */
export const WORDS: { title: string; subtitle: string; seal: string; entry: string[]; about: string[]; honest: string[] } = {
  title: '安乐窝',
  subtitle: '心能安处即桃源',
  seal: '观物',
  entry: [
    '柴门未闩，推开便是。',
    '此间不问吉凶，但看花开叶落、斗转星移。',
    '且行且看，不赶时辰。',
  ],
  about: [
    '邵雍，字尧夫，北宋人，生于大中祥符四年十二月（1011年底，按公历已是1012年1月），卒于熙宁十年（1077）七月，年六十七。祖上是范阳人，幼时随父迁居共城（今河南辉县），在苏门山百源之上读书，从李之才受《易》学。身后朝廷赐谥「康节」，后人因此也称他邵康节。',
    '皇祐元年（1049），他奉父迁居洛阳。起初「蓬荜环堵，不芘风雨」，亲自打柴做饭，奉养父母。嘉祐七年（1062），西京留守王拱辰在天津桥南为他盖屋三十间，富弼命门客买下对面一座园子；后来官府要发卖这块地，司马光等二十余家凑钱替他买下。他作诗道谢：「七千来步平流水，二十余家争出钱。」他名其居曰「安乐窝」，自号安乐先生。',
    '春秋两季，天气晴好，他便乘一辆小车出门，一人拉着，兴之所至，随处可去。到了谁家，那家老少都欢喜，说「吾家先生至也」。有十余家照安乐窝的样子另盖了屋，等他来住，称作「行窝」。朝廷两度授官，他推辞不得，受了命，终究称病未去上任。',
    '他著有《皇极经世》，以元、会、运、世把天地古今排成一部大历，其中《观物篇》讲「以物观物」：放下自己的好恶去看，物便显出本来的样子。诗集名《伊川击壤集》，他自称是「自乐之诗」。临终前有诗：「生于太平世，长于太平世。老于太平世，死于太平世。客问年几何，六十有七岁。俯仰天地间，浩然无所愧。」',
    '园中这座安乐窝，不是洛阳天津桥南旧居的复原，只依邵雍诗文里的意思，想出一处桃花源：有桃有溪，有亭有田，也有邻人。你自外乡来，借住于此；主人访友未归，草堂、园子和借你种的两小畦地，都托你照看。不妨读他的书，抚他的琴，闲来看云，问问农夫地里的事，也教孩子认认北斗。',
    '后世把邵雍说成能知未来的术士，托名于他的占卜书很多。园中一概不用：不起卦，不断吉凶。六十四卦只当「象」看：井边是井，灶上是鼎，风吹水面是涣。',
  ],
  honest: [
    '「心能安处即桃源」是为此园写的一句，意思从邵雍来，字句不是他的。邵雍自己说过「何处是仙乡，仙乡不离房」「心安身自安，身安室自宽」。古人相近的句子有白居易「我生本无乡，心安是归处」「无论海角与天涯，大抵心安即是家」「心泰身宁是归处，故乡何独在长安」，苏轼「此心安处是吾乡」。',
    '「春种秋收，便是大吉」也是为此园写的一句，有人问年景，你便这样答；它不出于任何一本书。邵雍写田家，有《力穑吟》：「春时耕种，夏时耘耨。秋时收治，冬时用受。」',
    '柴门上的联「闭门即是深山，读书随处净土」是明代陈继儒的话，不是宋人的。明人李乐《见闻杂记》、吴应箕《读书止观录》都把它记在陈继儒名下，《古今图书集成》所录陈继儒《长者言》（即《安得长者言》）里也有；陆绍珩把它辑入《醉古堂剑扫》卷四，这部书清代被改题《小窗幽记》、署陈继儒撰，因此常说它出自《小窗幽记》。它比邵雍晚五百多年，是今人为这扇门选的。',
    '《山村咏怀》（「一去二三里」）旧题邵雍，但他的诗集各本都不载，能查到的最早引用在清代，都不署作者。放在园中，只当孩子们数数的歌。',
    '村里人说的话，都是为此园写的，不是古书里的。古书原文旁都注了出处；白话解说是今人的话。',
    '「观物亭」之名与园中屋舍陈设，都出于想象。邵雍的安乐窝在洛阳城里，不在山野；不过他写过许多「观物」的诗文，《皇极经世》的篇名便叫「观物」。',
    '二十四节气下的农事，是今人照洛阳一带的旱作写的；物候三候与所引古书都是原文。',
  ],
};
