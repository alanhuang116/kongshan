import { describe, expect, it } from 'vitest';
import { ownerOf } from '../server/sync/db.mjs';

/**
 * 归属键是 V7 的核心口径：写错这里，档案就会落在"没人认得出"的键上。
 * 匿名期按设备；绑定后按身份库的 user_id。
 */
describe('ownerOf', () => {
  const local = '11111111-2222-4333-8444-555555555555';
  const identity = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

  it('匿名期：归属键就是设备自己的 local_uid', () => {
    expect(ownerOf({ local_uid: local, identity_uid: null, status: 'anonymous' })).toBe(local);
  });

  it('已绑定：归属键换成身份库的 user_id', () => {
    expect(ownerOf({ local_uid: local, identity_uid: identity, status: 'bound' })).toBe(identity);
  });

  it('状态说绑了但 identity_uid 是空的：退回 local_uid，不写一个空键', () => {
    expect(ownerOf({ local_uid: local, identity_uid: null, status: 'bound' })).toBe(local);
  });

  it('大小写统一成小写（pg 回来的 uuid 本来就小写）', () => {
    expect(ownerOf({ local_uid: local.toUpperCase(), identity_uid: null, status: 'anonymous' })).toBe(local);
  });

  it('没有 link / 坏 uuid：null（调用方据此回 401，不写库）', () => {
    expect(ownerOf(null)).toBeNull();
    expect(ownerOf({ local_uid: 'not-a-uuid', identity_uid: null, status: 'anonymous' })).toBeNull();
  });

  it('merged / retired 目前没有代码会产生：仍按 local_uid，不做链式追踪', () => {
    expect(ownerOf({ local_uid: local, identity_uid: identity, status: 'merged' })).toBe(local);
    expect(ownerOf({ local_uid: local, identity_uid: identity, status: 'retired' })).toBe(local);
  });
});
