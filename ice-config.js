/* C-games 联机 / 语音的 WebRTC 配置（普通脚本，挂全局，非 ES module）
 *
 * 为什么集中：原来 5 个页面各写一份 ICE，改配置要改 5 处；且旧版本含已作废的
 * openrelayproject 免费 TURN 凭据（官方改为注册账号拉取、openrelay.metered.ca
 * DNS 被黑洞到 192.0.2.1），实际拿不到中继，跨网语音因此不通（2026-11-05 日志）。
 *
 * 现状：保留国内可达的 STUN（点对点能连时走它们，最快、不花钱）。
 *       TURN 留空 —— 没有可用的公共 TURN 了。要支持跨网（一边 WiFi 一边手机流量）
 *       必须在自己的服务器上部署 coturn，把下面的 turn/turns 填进来（见下方说明）。
 *
 * 各页面引用（相对路径按页面所在目录）：
 *   根目录 play.html            → ./ice-config.js
 *   bell/ turtle/ watch/        → ../ice-config.js
 *   bell/multi/ bell/duel/      → ../../ice-config.js
 * 加载顺序：必须在各页面的 app.js / play.html 联机脚本之前，且不要用 defer 以免顺序颠倒。
 */
(function () {
  'use strict';

  // —— 自有 TURN（可选，留空即只用 STUN）——
  // 部署 coturn 后填这里；没有就保持空数组，跨网请用 Bell 稳定通道（SU77315）。
  // 格式示例（把 <域名> 换成你的，<用户名>/<凭据> 换成 coturn 的账号）：
  //   { urls: 'turn:<域名>:3478', username: '<用户名>', credential: '<凭据>' },
  //   { urls: 'turn:<域名>:443?transport=tcp', username: '<用户名>', credential: '<凭据>' },
  //   { urls: 'turns:<域名>:5349', username: '<用户名>', credential: '<凭据>' }
  // turns 需要 CA 签发、与域名匹配的证书；turn 的 443?transport=tcp 是 TCP 兜底。
  var OWN_TURN = [];

  var STUN = [
    { urls: ['stun:stun.qq.com:3478', 'stun:stun.miwifi.com:3478', 'stun:stun.chat.bilibili.com:3478'] },
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }
  ];

  window.CGAMES_RTC_CONFIG = {
    iceServers: STUN.concat(OWN_TURN),
    iceCandidatePoolSize: 2
  };

  // —— 自建 PeerServer（可选）——
  // 只有 0.peerjs.com 公共信令不可达时才需要。填了之后各页面 new Peer 的 options
  // 需展开这段（host/port/path/secure）。保持 null 则继续用 PeerJS 公共云信令。
  window.CGAMES_PEER_SIGNALING = null;
  // 示例：{ host: 'peer.<域名>', port: 443, path: '/peerjs', secure: true }
})();
