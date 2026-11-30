-- ============================================================================
-- V6：一个统一身份可以挂多台设备（存档跟账号走）
--
-- V1 里的 anlewo_identity_link_subject_uq 是 (provider, issuer, subject) 唯一索引，
-- 它把"一个身份只能绑一个 local_uid"钉死了：换手机、换浏览器、清过站点数据之后，
-- 新 uid 绑同一身份会 23505（HTTP 409 identity_already_bound），存档就永远找不回来。
-- 本脚本把它放宽为普通索引（保留按身份查设备的效率），绑定关系变成 N:1。
--
-- 存档仍然只认 local_uid（anlewo_save.user_id 不动、不迁一行）；"这个人最新的档"
-- 由同步层按 identity_uid 归集、取 updated_at 最新的一份（见 server/sync/db.mjs）。
--
-- 幂等：重复执行只会在索引已存在时什么都不做。
-- ============================================================================

DROP INDEX IF EXISTS anlewo_identity_link_subject_uq;

CREATE INDEX IF NOT EXISTS anlewo_identity_link_subject_idx
  ON anlewo_identity_link (provider, issuer, subject)
  WHERE status IN ('bound', 'merged') AND subject IS NOT NULL;
