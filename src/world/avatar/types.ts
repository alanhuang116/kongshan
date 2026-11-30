/**
 * 小人：安乐窝里由你操纵着走动的那个人（来作客的外乡人，男或女），村里的农夫、童子、老人也是同一副身子换一身打扮。
 * 这里只有接口——怎么建模、怎么动在 figure.ts 等文件里。
 *
 * 分工：位置与朝向由外面（player.ts、life/）设在 root 上；小人自己负责「身体怎么动」：
 *   走路的步态（步幅与速度同步，脚不打滑）、站立时的呼吸、四种姿态（站 / 跪 / 坐 / 蹲）之间的过渡、
 *   俯身（鞠躬、叩拜）、手的几种摆法、把手伸到世界里的某一点（反向运动学）、头看向某处。
 * 各项活动靠这几样拼出所有动作：东西（锄、篮、杖、竿……）由活动自己移动，小人的手跟着伸过去。
 */
import type * as THREE from 'three';
import type { RGB } from '../ink/ink';

/**
 * 姿态。sit 是席地盘腿坐（琴桌前、榻上、蒲团上）；bench 是坐在凳上——两腿垂着，大腿差不多平、小腿差不多直，脚踩在地上。
 * 两种坐法 root 放的地方不同：sit 的 root 在臀下的那个面上；bench 的 root 仍在脚踩的地上（所以站起、坐下不用挪 root）。
 * lie 是仰卧（观星）：root 与 sit 一样在臀下那个面上（席面），头朝身后（−z）、脚朝前（+z）——
 *   躺平后头顶在 root 后约 0.75 米、脚尖在 root 前约 0.9 米，席要铺得下这一段。站着直接给 lie 会先坐下再躺；躺着给 stand 会先坐起再站。
 */
export type PoseName = 'stand' | 'kneel' | 'sit' | 'crouch' | 'bench' | 'lie';
/**
 * 头上：none 光着髻（束一条带）；li 斗笠（戴着，或挂在背后）；jin 幅巾（软巾裹着髻，脑后垂两条带——读书人）；
 * bun 妇人的髻（插一根簪）；tufts 童子的总角（头顶两个小髻）。
 * 外乡客的几样（衣饰铺里有）：
 *   男子——dongpo 东坡巾（高而方的巾，外一重墙矮一些、四角对着前后左右）；futou 软脚幞头（裹着头、脑后一个高起的巾子，两条软脚垂到肩）；
 *          guan 小冠（髻上一顶小冠，横贯一根簪）。
 *   女子——gaoji 高髻（髻盘得高，略向前倾）；baoji 包髻（髻用一方帕子包起来，打一个结）；huaguan 花冠（髻上一圈花，四季的花各一两朵——宋人叫「一年景」）。
 */
export type HatKind = 'none' | 'li' | 'jin' | 'bun' | 'tufts' | 'dongpo' | 'futou' | 'guan' | 'gaoji' | 'baoji' | 'huaguan';
/**
 * 身上戴的小物件（attire.ts 里各有画法）：
 *   头上——zanYin 银簪、zanYu 玉簪、zanJin 金簪；buyao 步摇（簪头垂一串珠叶，走起来晃）；huazan 簪花（髻边、巾边一朵花）；zhuhua 珠花（髻前一簇珍珠）；
 *          erdang 耳珰（两耳各垂一颗珠，跟着头晃）。
 *   腰间——pei 玉佩（绦上系一枚玉璧，下垂流苏）；nang 香囊（绣的小囊）；jinbu 禁步（女子压裙的一串玉）；hebao 荷包；shan 折扇（插在腰带上）。
 */
export type OrnId = 'zanYin' | 'zanYu' | 'zanJin' | 'buyao' | 'huazan' | 'zhuhua' | 'erdang' | 'pei' | 'nang' | 'jinbu' | 'hebao' | 'shan';

/**
 * 一身打扮。颜色都按画法给：颜料（一层透在纸上的颜色）与浓度（叠几层）——见 docs/INK.md。
 * 造人时给其中几样就行，其余取读书人那一身（avatar/parts.ts 的 SCHOLAR）。
 */
export interface Look {
  /** 衣：颜料与浓度 */ robe: RGB; robeDens: number;
  /** 0 是透在纸上的淡彩（夜里跟着纸暗下去，远了褪成墨色）；1 是不透明的粉彩（白衣：夜里、远处都留着自己的颜色） */
  body: number;
  /** 下裳另一色（襦裙的裙）；不给就上下同色 */ skirt?: RGB; skirtDens?: number;
  /** 领缘、袖口、下摆的边 */ trim: RGB; trimDens: number;
  /** 绦带、腰带 */ sash: RGB; sashDens: number;
  hair: RGB; hairDens: number;
  skin: RGB; skinDens: number;
  shoes: RGB; shoesDens: number;
  hat: HatKind;
  /** 斗笠戴在头上（否则挂在背后） */ hatWorn: boolean;
  /** 斗笠、巾的颜料与浓度 */ hatPig: RGB; hatDens: number;
  /** 身量：1 是一米五八 */ scale: number;
  /** 头的大小（童子头大，给 1.25 上下） */ head: number;
  /** 袖子的肥瘦：1 是垂下来成袋的大袖，0.3 上下是干活人挽着的窄袖 */ sleeve: number;
  /** 衣长：下摆离地多高（米）。0.085 是垂到脚踝的长衫；0.4 以上是短褐，露出小腿 */ hem: number;
  /** 露出来的小腿的颜色（光腿给肤色，绑腿、裤给布色）；不给是白袜 */ leg?: RGB; legDens?: number;
  /** 须：0 没有 … 1 长须 */ beard: number;
  /** 蓑衣（披在肩背上的两层草） */ cape: boolean;
  /** 一点点缀色（发绳、童子身上的那一点红） */ accent?: RGB;
  /** 衣纹（衣上那几笔线）画几成：0 不画 … 1 */ folds: number;
  /** 背光面是受光面的几倍浓 */ shade: number;
  /**
   * 身形：m 男子（默认）；f 女子——肩窄、腰细、颈细一点，手脚小一点，步子略小。个子另由 scale 给
   */
  build?: 'm' | 'f';
  /** 领：cross 交领右衽（默认）；round 圆领（襕衫）；duijin 对襟（褙子、鹤氅：两襟直下不交，中间露出里面的衣） */
  collar?: 'cross' | 'round' | 'duijin';
  /**
   * 罩在外头的那一件（褙子、鹤氅）：颜料、浓度、下摆离地多高（米；0.1 垂到脚面，0.45 到膝）。
   * 下摆以下露出里面的长衣（robe）或裙（skirt）；两侧开衩处、对襟敞开处也露出里面的。袖子是这一件的
   */
  coat?: RGB; coatDens?: number; coatHem?: number;
  /** 襕：膝下一道横襕（襕衫）——离地多高（米；不给就没有） */
  lan?: number;
  /** 里衣（对襟敞开处、领口露出来的那一点）：不给是素白 */
  inner?: RGB; innerDens?: number;
  /** 花（花冠、簪花）的颜料：不给按季节的花色 */
  flower?: RGB;
  /** 身上戴的小物件（attire.ts） */
  orn?: OrnId[];
}
/**
 * 手的摆法：free 自然下垂、走路时随步子摆（跑起来屈肘前后摆）；sleeve 两手拢在身前（古人站立行走的常态）；pray 胸前合十；
 * lap 叠放腹前（坐着时即禅定印）；back 负手——两手背在身后，右手握着左腕（读书人散步、站着看景的样子）
 */
export type HandsName = 'free' | 'sleeve' | 'pray' | 'lap' | 'back';
export type Side = 'L' | 'R';
/**
 * 闲时的小动作（只在站着或走着、手没被别的事占着时做；做事时一概不出）：
 * tidy 理一理袖子（一手拈住另一只袖口抖两下）；sky 抬头望天（两手背到身后）；glance 回头看一眼；stretch 伸个懒腰；
 * beard 捻须；look 走着往旁边看一眼；shade 抬袖遮雨（小臂斜横在额前，一直举着，直到给 null）
 */
export type GestureName = 'tidy' | 'sky' | 'glance' | 'stretch' | 'beard' | 'look' | 'shade';

/**
 * 身下的东西。两种用法：
 *   跪、盘腿坐（kneel / sit）——垫子（蒲团、拜垫）：root 在垫子的顶面上；垫子以外的衣摆、脚、按地的手会落到地面去。
 *   坐凳（bench）——凳、石凳、车座：root 在脚踩的地面上，h 是凳面比这地面高多少，cz 是凳面的中心在脚后面多远（负数）。
 *     不给 cz 就是 −0.34：这时小腿是直的、大腿是平的（凳高 0.40–0.48 时）。凳心离脚近些（如 −0.2），脚就收在膝下。
 */
export interface Seat {
  /** 垫子的顶面比地面高多少；bench 时是凳面比脚下的地面高多少 */ h: number;
  /** 圆垫的半径（蒲团） */ r?: number;
  /** 方垫的半宽、半深（拜垫） */ hx?: number; hz?: number;
  /** 垫子的中心在小人自己坐标里的位置（默认就在身下）；bench 时 cz 是凳面的中心（默认 −0.34，在脚后） */ cx?: number; cz?: number;
}
export interface ReachOpts {
  /** 手指（或手里的东西）指向哪：世界方向。不给就顺着前臂 */
  dir?: THREE.Vector3;
  /** 手心朝哪：世界方向。不给就由它自己定 */
  palm?: THREE.Vector3;
  /**
   * 满把攥着一根杆（竿、提梁、柄）：给杆的方向（世界）。这时目标点是杆上那一点，手指顺着小臂伸过去、与杆垂直地绕过它，
   * 掌心朝着杆、落在杆靠小臂的那一侧（不插进杆里）；palm 只用来挑掌心朝哪一边（不给是手背朝上）。给了 grip 就不看 dir
   */
  grip?: THREE.Vector3;
  /** 过渡的快慢（1/秒），默认 10；越大跟得越紧 */
  rate?: number;
}

/**
 * 踢一脚（蹴鞠）：每帧给一份，身子照着它的时刻摆（备、收、抡、碰、随、收回，见 kick.ts）。碰上那一刻脚背正好贴着鞠。
 * 只在站着时做；撑着的那只脚不动，前襟掀开露出脚来。给 null 收住（脚、身子缓缓放回去）。
 */
export interface Kick {
  /** 用哪只脚 */ side: Side;
  /** up 颠（脚背托起来）· pass 传（脚背往前上方送）· chip 挑（脚尖把地上的鞠挑起来） */
  kind: 'up' | 'pass' | 'chip';
  /** 碰上那一刻鞠心在哪（世界）、鞠的半径（米）。踢个空时给脚本来该碰到的那一点 */
  ball: THREE.Vector3; r: number;
  /** 离碰上的那一刻几秒：之前是负的，之后是正的 */
  t: number;
  /** 哪一刻起的脚（也从碰上算，是负的；可以是将来的一刻）；还不知道起不起脚（只是备着）给 null */
  press: number | null;
  /** 第几脚：换了一脚就换一个数（同一只脚、同一样接连踢两脚时，身子靠它分得清） */ n?: number;
}

export interface Avatar {
  /** 根：原点在两脚之间的地面上，面朝自己的 +z。外面设 position 与 rotation.y */
  root: THREE.Group;
  /** 站直时的身高、眼睛的高度（米） */
  readonly height: number;
  readonly eyeY: number;
  /**
   * 关节与挂点。handL / handR 是掌心的挂点：原点在掌心，+y 指向指尖，+z 是手心朝的方向——
   * 把东西 add 上去它就被「拿着」了。都可以 getWorldPosition 取世界坐标。
   */
  joints: { hips: THREE.Object3D; chest: THREE.Object3D; head: THREE.Object3D; handL: THREE.Object3D; handR: THREE.Object3D };
  /** 姿态（有过渡，dur 秒，默认约 0.9） */
  setPose(p: PoseName, dur?: number): void;
  readonly pose: PoseName;
  /** 手的摆法（有过渡） */
  setHands(h: HandsName, dur?: number): void;
  /**
   * 俯身的目标值 0…1（内部平滑）：站着是鞠躬；跪着是叩拜——上身伏下、额头近地、两手前伸按在地上；坐着是略略低头。
   */
  bow: number;
  /** 上身另外扭多少（弧度，正是往左转；胸、肩跟着转，胯不动）。扫地这类由腰带着的动作用；不用时给 0 */
  twist?: number;
  /** 把一只手伸到世界里的一点（掌心到那里）；给 null 则放回姿态自己的摆法。够不着时尽量伸过去 */
  reach(side: Side, target: THREE.Vector3 | null, o?: ReachOpts): void;
  /** 头转向世界里的一点（有限度）；null 则看前方 */
  lookAt(p: THREE.Vector3 | null): void;
  /** 踢一脚（每帧给；null 收住） */
  kick?(k: Kick | null): void;
  /**
   * 每帧调用。speed：地面速度（米/秒，0 即站着）；climb：坡度（升/程，上台阶为正、下为负）；turn：转身的角速度（弧度/秒，用来让身子略倾）。
   */
  update(dt: number, t: number, move: { speed: number; climb?: number; turn?: number }): void;
  /** 每落一步调用一次（给脚步声用） */
  onStep: ((foot: Side) => void) | null;
  /** 脚下真实的地面：fn 收世界坐标 (x, z)，返回那里地面的世界高度（界外为 null）。有了它，上下台阶时脚落在踏面上 */
  setGround?(fn: ((x: number, z: number) => number | null) | null): void;
  /** 身下垫着什么（坐蒲团、跪拜垫时由活动告诉他）；null 即直接在地上 */
  setSeat?(s: Seat | null): void;
  /**
   * 闲时的一个小动作（side：1 偏左手、−1 偏右手；不给随便）。正被别的事占着（见 engaged）时不做；做到一半被占了就收住。
   * shade 是「一直举着」的，给 null 才放下；别的做完自己收。
   */
  gesture?(name: GestureName | null, side?: 1 | -1): void;
  /** 此刻在做哪个小动作（收尾的那一段也算） */
  readonly gesturing?: GestureName | null;
  /** 此刻（要换成的）手的摆法 */
  readonly hands?: HandsName;
  /** 站好了、能迈步了（姿态是 stand，过渡也走完了）。坐着、躺着、正起身时为假——行者这时不听行走的输入，免得人没站起来就滑着走 */
  readonly ready?: boolean;
  /** 正被「外面」占着：不是站着、在俯身、手伸着、手里拿着东西、头看着某处、身下垫着东西——做事时都是这样，闲时的小动作这时不出 */
  readonly engaged?: boolean;
  /**
   * 雨具（斗笠、蓑衣）：要戴几成，0…1（下雨下雪、人在外头时给 1）。身子自己慢慢戴上、卸下（约一秒：斗笠从背后翻上头、
   * 蓑衣自肩上披下来，右手空着就扶着笠沿）；instant 为真直接到位（没人看着、刚换了处）。本来戴着斗笠、披着蓑衣的人不另加
   */
  setGear?(v: number, instant?: boolean): void;
  /** 此刻雨具戴到几成（0…1） */
  readonly gearK?: number;
  setVisible(v: boolean): void;
  dispose(): void;
}
