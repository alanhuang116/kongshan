-- ============================================================================
-- V7：存档归属真实用户 —— anlewo_save.user_id = 身份库 users.user_id
--
-- 语义变更（V1 的"存档只认 local_uid，与身份解耦"到此为止）：
--   user_id 从"设备键"变成"归属键 owner"：
--     已绑定身份 → identity_uid（= yiwen_identity.users.user_id），一个真实用户一份档
--     匿名期     → local_uid（没登录也照旧能存）
--   登录/绑定时，设备自己那份匿名档被"认领"到身份名下（server/sync/db.mjs 的 claim）。
--   客户端协议完全不变：仍只报 uid + sync_key，owner 由服务端按 anlewo_identity_link 解析。
--
-- 因此必须去掉这四个指向 link(local_uid) 的外键：identity_uid 不是 link 的主键值，
-- 且身份库是另一个 database，跨库本来也建不了物理 FK（引用完整性由"先过 /userinfo 才写 identity_uid"保证）。
-- 保留的：anlewo_sync_key.local_uid → link(local_uid)（凭证属于设备，不属于人）。
--
-- 存量：只把"已绑定身份"的那几台设备名下的 save / ink / device 搬到身份名下。
-- 账户名下已经有档的不搬（既有档为准，设备那份留原键不动），不做逐版裁决——
-- 那台设备下次开页面照常 pull → 走已有的对账（本地没改就采纳账户那份，改过就本地优先并留快照）。
--
-- 幂等：可重复执行。
-- ============================================================================

ALTER TABLE anlewo_save          DROP CONSTRAINT IF EXISTS anlewo_save_user_id_fkey;
ALTER TABLE anlewo_save_snapshot DROP CONSTRAINT IF EXISTS anlewo_save_snapshot_user_id_fkey;
ALTER TABLE anlewo_ink           DROP CONSTRAINT IF EXISTS anlewo_ink_user_id_fkey;
ALTER TABLE anlewo_device        DROP CONSTRAINT IF EXISTS anlewo_device_user_id_fkey;

-- 认领时"账户名下已有档 → 设备那一版留底后删行"用的原因值
ALTER TABLE anlewo_save_snapshot DROP CONSTRAINT IF EXISTS anlewo_save_snapshot_reason_check;
ALTER TABLE anlewo_save_snapshot ADD  CONSTRAINT anlewo_save_snapshot_reason_check
  CHECK (reason IN ('sync','pre_bind','pre_claim','migration','manual'));

COMMENT ON COLUMN anlewo_save.user_id IS
  '存档归属键：已绑定身份时 = yiwen_identity.users.user_id；匿名期 = local_uid。跨库逻辑外键，无物理 FK。';
COMMENT ON COLUMN anlewo_ink.user_id IS
  '笔迹归属键，口径同 anlewo_save.user_id：已绑定身份时为 identity_uid，匿名期为 local_uid。';
COMMENT ON COLUMN anlewo_device.user_id IS
  '设备归属键，口径同 anlewo_save.user_id；device_id 仍是设备自己的主键。';

-- 回填：已绑定设备名下的存档 / 笔迹 / 设备台账搬到身份名下
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT local_uid, identity_uid
      FROM anlewo_identity_link
     WHERE status = 'bound' AND identity_uid IS NOT NULL
  LOOP
    -- 存档：账户名下没有档才搬（有档就以那个为准，设备这份留在原键上不动）
    UPDATE anlewo_save
       SET user_id = r.identity_uid
     WHERE user_id = r.local_uid
       AND NOT EXISTS (SELECT 1 FROM anlewo_save WHERE user_id = r.identity_uid);

    -- 笔迹：逐篇搬，同一篇按 updated_at 取新（与运行期 claim 同一个口径）
    INSERT INTO anlewo_ink (user_id, piece_hash, piece_key, chars, char_total, updated_at)
      SELECT r.identity_uid, piece_hash, piece_key, chars, char_total, updated_at
        FROM anlewo_ink
       WHERE user_id = r.local_uid
    ON CONFLICT (user_id, piece_hash) DO UPDATE
       SET chars = EXCLUDED.chars, char_total = EXCLUDED.char_total,
           piece_key = EXCLUDED.piece_key, updated_at = EXCLUDED.updated_at
     WHERE anlewo_ink.updated_at < EXCLUDED.updated_at;
    DELETE FROM anlewo_ink WHERE user_id = r.local_uid;

    -- 设备台账
    UPDATE anlewo_device SET user_id = r.identity_uid WHERE user_id = r.local_uid;
  END LOOP;
END $$;
