/**
 * `db.mjs` 的手写类型（只声明测试用到的入口）。
 *
 * 同 `identity.d.mts` / `http.d.mts`：服务端跑的是 Node 侧的 .mjs，仓库里没有 TS 版本；
 * `tsc --noEmit` 会连 `tests/` 一起检查，所以测试 import 它时需要这份形状。
 */

/** 一行 anlewo_identity_link（只列 ownerOf 用得着的三列） */
export interface IdentityLinkRow {
  local_uid: string;
  identity_uid: string | null;
  status: 'anonymous' | 'bound' | 'merged' | 'retired';
}

/**
 * 归属键：已绑定身份 = identity_uid，匿名期 = local_uid；没有 link / 坏 uuid 时 null。
 */
export function ownerOf(link: Pick<IdentityLinkRow, 'local_uid' | 'identity_uid' | 'status'> | null): string | null;
