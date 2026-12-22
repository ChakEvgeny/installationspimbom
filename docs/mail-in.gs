/**
 * Pimbom Instalações: replies to chat e-mails go back into the site chat and Telegram.
 * Runs in the e.chak@pimbom.com account (info@ is a group that forwards there).
 * Setup: Project settings -> Script properties -> MAIL_IN_SECRET (same value as on Vercel),
 * then run setup() once and allow Gmail access. It installs a 1-minute trigger.
 * This is a separate Apps Script project from the Pimbom Obras one: each has its own MAIL_IN_SECRET.
 */
var ENDPOINT = 'https://installations.pimbom.com/api/mail-in';
var LABEL = 'pimbom-instalacoes-synced';

function checkReplies() {
  var secret = PropertiesService.getScriptProperties().getProperty('MAIL_IN_SECRET');
  if (!secret) throw new Error('Не задано свойство MAIL_IN_SECRET');
  var me = Session.getEffectiveUser().getEmail().toLowerCase();
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  var threads = GmailApp.search('subject:"Pimbom Instalações" is:unread newer_than:7d -label:' + LABEL, 0, 20);

  threads.forEach(function (thread) {
    var ref = (thread.getFirstMessageSubject().match(/\[#([0-9a-f]{6})\]/i) || [])[1];
    if (!ref) return;
    thread.getMessages().forEach(function (m) {
      if (!m.isUnread()) return;
      var from = (m.getFrom().match(/<([^>]+)>/) || [null, m.getFrom()])[1].trim().toLowerCase();
      if (from === me) { m.markRead(); return; }
      var body = cleanBody(m.getPlainBody());
      if (!body) { m.markRead(); return; }
      var res = UrlFetchApp.fetch(ENDPOINT, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-mail-secret': secret },
        payload: JSON.stringify({ ref: ref.toLowerCase(), from: from, body: body }),
        muteHttpExceptions: true
      });
      // 200 = доставлено; 4xx = не наш отправитель/чат — тоже помечаем, чтобы не крутить вечно.
      if (res.getResponseCode() < 500) m.markRead();
    });
    if (!thread.isUnread()) thread.addLabel(label);
  });
}

// Убирает цитату нашего письма и подпись из ответа.
function cleanBody(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n');
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    if (/^\s*>/.test(l)) break;
    if (/^(On|Em|El|Le|Am)\s.+(wrote|escreveu|escribió|a écrit|schrieb):?\s*$/i.test(l)) break;
    if (/^.{0,80}\d{4}.{0,80}(пишет|написал|написала):?\s*$/i.test(l)) break;
    if (/^-{2,}\s*$/.test(l) || /^_{5,}/.test(l)) break;
    if (/^(Sent from|Enviado do|Отправлено с)/i.test(l)) break;
    out.push(l);
  }
  return out.join('\n').trim().slice(0, 2000);
}

// Run once: installs the every-minute trigger (no duplicates).
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkReplies') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('checkReplies').timeBased().everyMinutes(1).create();
  checkReplies();
}
