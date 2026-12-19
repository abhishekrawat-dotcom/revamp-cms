/* The one client for Google's Gemini API.

     callGeminiJson(prompt, schema, opts)  ->  Promise<{ parsed, provider, model } | failure>
     callGeminiImage(prompt, opts)         ->  Promise<{ mimeType, base64, provider, model } | failure>
     failure = { error, status, code, retryable, timeoutMs?, provider }       (these never reject)
   provider is always 'gemini' here; model is the model that answered.

   opts: { inlineFile: { mimeType, data (base64) }, inlineFiles: [the same] (at most 3 in all), timeoutMs = 60000, retry = true, deadlineAt (ms epoch),
           maxOutputTokens, route, eventId, user }      — route / eventId / user only label the log line.
     callGeminiJson also takes  images: [{ mimeType, data (base64) }]  — up to 6 pictures for the model to look at.
     callGeminiImage also takes image: { mimeType, data (base64) }     — a picture to EDIT rather than start from nothing,
                     and images: [{ mimeType, data, label }]  — up to 3 reference pictures, each sent after its label.

   FAILURES and failure(code, extra) are exported so the other provider's client (claude.js) answers with
   the same codes, statuses and sentences: a page cannot tell, and need not know, which one failed.
   DEFAULT_TIMEOUT_MS is exported so llm.js can tell whether a call here still fits before its deadline.

   `error` is a sentence fit to show an event owner; `status` is what the route should answer with; `code`
   tells the page which failure it was, so it never has to guess from the wording:
     ai-quota 429 · ai-config 503 · ai-rejected 502 · ai-unavailable 502 · ai-timeout 504 (with timeoutMs)
     ai-blocked 422 · ai-bad-output 502
   `retryable` says whether the same request may succeed if the person tries again later.

   Every call costs money, so a failure is repeated at most once and only when the provider cannot have
   done the work: the connection failed before any answer, or it answered 500 / 503. A timeout, a quota or
   key error, a refusal, a safety block or an unusable answer is never sent a second time.

   What the provider said is written to the server log and never returned. Each call logs one line with
   its route, event, outcome, duration, prompt size and token counts. */

/* every call's log line is also written down as one document (lib/ai-ledger.js: the owner's API usage page) */
var ledger = require('./ai-ledger');

var GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';
var GEMINI_TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-3.8-flash';
var GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';

var DEFAULT_TIMEOUT_MS = 60000;
var RETRY_PAUSE_MS = 1500;
var INLINE_FILE_TYPES = ['application/pdf', 'text/plain'];
var MAX_FILES = 3;
var IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
/* the most pictures one call may carry (each caller keeps its own, smaller, limit): 16 since 30 Nov 2026, for Books'
   reference designs, where a large PDF is read in the browser and up to 8 of its pages (two such PDFs: 16) come as
   pictures (books-ai.js MAX_REF_IMAGES). Both providers take far more; 16 pictures of 1600 px are about 6 MB. */
var MAX_IMAGES = 16;

var FAILURES = {
  'ai-quota': { status: 429, retryable: true, error: 'The AI service is at its limit right now. Try again in a few minutes.' },
  'ai-config': { status: 503, retryable: false, error: 'AI features are not set up on this server. Tell the ETB2B EventSphere team.' },
  'ai-rejected': { status: 502, retryable: false, error: 'The AI service could not take this request. Tell the ETB2B EventSphere team.' },
  'ai-unavailable': { status: 502, retryable: true, error: 'The AI service is not answering right now. Try again in a minute.' },
  'ai-timeout': { status: 504, retryable: true, error: 'This took too long and was stopped - nothing was changed. Try again.' },
  'ai-blocked': { status: 422, retryable: false, error: 'The AI could not work with this content. Try rewording the brief.' },
  'ai-bad-output': { status: 502, retryable: true, error: 'The AI gave an answer we could not use. Try again.' }
};

function failure(code, extra) {
  var f = FAILURES[code];
  return Object.assign({ error: f.error, status: f.status, code: code, retryable: f.retryable }, extra || {});
}

/* One picture as a request part. A caller's mistake (a type the model cannot read, no data) throws. */
function imagePart(image, who) {
  var type = String((image && image.mimeType) || '').split(';')[0].trim().toLowerCase();
  if (IMAGE_TYPES.indexOf(type) === -1) throw new Error(who + ': a picture must be PNG, JPEG, WebP or GIF, not "' + type + '".');
  if (!image.data || typeof image.data !== 'string') throw new Error(who + ': a picture needs its base64 data.');
  return { inlineData: { mimeType: type, data: image.data } };
}

function apiBase() { return (process.env.GEMINI_API_BASE || GEMINI_API_BASE).replace(/\/+$/, ''); }

function failureForStatus(status) {
  if (status === 429) return 'ai-quota';
  if (status === 401 || status === 403) return 'ai-config';
  if (status === 400 || status === 404) return 'ai-rejected';
  return 'ai-unavailable';
}

/* One HTTP exchange. -> { data, usage } on a 200 with a JSON body, otherwise { code, upstreamStatus, detail, before } —
   `before` is true when nothing came back at all (so the provider did no billable work). */
function post(model, body, apiKey, timeoutMs) {
  var controller = new AbortController();
  var timedOut = false, answered = false;
  var timer = setTimeout(function () { timedOut = true; controller.abort(); }, timeoutMs);
  return fetch(apiBase() + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
    signal: controller.signal
  }).then(function (res) {
    answered = true;
    return res.text().then(function (text) {
      if (!res.ok) return { code: failureForStatus(res.status), upstreamStatus: res.status, detail: text.slice(0, 600) };
      var data;
      try { data = JSON.parse(text); } catch (e) { return { code: 'ai-bad-output', upstreamStatus: res.status, detail: 'the response body was not JSON' }; }
      return { data: data, usage: (data && data.usageMetadata) || null };
    });
  }).catch(function (err) {
    if (timedOut) return { code: 'ai-timeout', detail: 'no complete answer within ' + timeoutMs + ' ms' };
    return { code: 'ai-unavailable', before: !answered, detail: String((err && err.cause && err.cause.code) || (err && err.message) || err).slice(0, 200) };
  }).finally(function () { clearTimeout(timer); });
}

function mayRetry(result, opts, timeoutMs) {
  if (opts.retry === false) return false;
  var providerHiccup = result.upstreamStatus === 500 || result.upstreamStatus === 503;
  if (!(providerHiccup || (result.code === 'ai-unavailable' && result.before))) return false;
  if (opts.deadlineAt && Date.now() + RETRY_PAUSE_MS + timeoutMs > opts.deadlineAt) return false;
  return true;
}

function logCall(kind, opts, started, attempts, promptChars, outcome, model) {
  var usage = outcome.usage || {};
  var line = {
    at: 'gemini', kind: kind, route: opts.route || '', eventId: opts.eventId || '', user: opts.user || '',
    model: model || '', code: outcome.code || 'ok', ms: Date.now() - started, attempts: attempts, promptChars: promptChars,
    promptTokens: usage.promptTokenCount || 0, outputTokens: usage.candidatesTokenCount || 0,
    thoughtTokens: usage.thoughtsTokenCount || 0, totalTokens: usage.totalTokenCount || 0
  };
  if (outcome.code) {
    if (outcome.upstreamStatus) line.upstreamStatus = outcome.upstreamStatus;
    if (outcome.detail) line.detail = outcome.detail;
    /* an answer that was not JSON: how it began, in the server's log only — never in the record of calls (ledger) */
    console.error(JSON.stringify(outcome.answerStart ? Object.assign({}, line, { answerStart: String(outcome.answerStart).slice(0, 300) }) : line));
  } else {
    console.log(JSON.stringify(line));
  }
  ledger.record(line);
}

/* The shared exchange: the key, the timeout that leaves room before deadlineAt, the one permitted retry,
   the log line. `read(data)` turns a 200 into the caller's result or a { code, detail }. */
function call(kind, model, body, promptChars, opts, read) {
  var started = Date.now();
  var apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    logCall(kind, opts, started, 0, promptChars, { code: 'ai-config', detail: 'GEMINI_API_KEY is not set' }, model);
    return Promise.resolve(failure('ai-config', { provider: 'gemini' }));
  }
  var timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  if (opts.deadlineAt) timeoutMs = Math.min(timeoutMs, opts.deadlineAt - Date.now());
  if (timeoutMs < 1000) {
    logCall(kind, opts, started, 0, promptChars, { code: 'ai-timeout', detail: 'no time left before the deadline' }, model);
    return Promise.resolve(failure('ai-timeout', { timeoutMs: opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS, provider: 'gemini' }));
  }

  /* what the call used, for the event's AI usage: Gemini's price is not tracked here, only its tokens
     (thinking included) and, for a picture, that one was made */
  function bill(u, made) {
    u = u || {};
    return { provider: 'gemini', model: model, inputTokens: u.promptTokenCount || 0, outputTokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), usd: null, pictures: kind === 'image' && made ? 1 : 0 };
  }
  function attempt(n) {
    return post(model, body, apiKey, timeoutMs).then(function (result) {
      if (result.code && n === 1 && mayRetry(result, opts, timeoutMs)) {
        return new Promise(function (resolve) { setTimeout(resolve, RETRY_PAUSE_MS + Math.floor(Math.random() * 500)); })
          .then(function () { return attempt(2); });
      }
      var outcome = result.code ? result : read(result.data);
      if (outcome.code) {
        logCall(kind, opts, started, n, promptChars, Object.assign({ usage: result.usage }, outcome), model);
        return failure(outcome.code, outcome.code === 'ai-timeout' ? { timeoutMs: timeoutMs, provider: 'gemini', usage: bill(result.usage, false) } : { provider: 'gemini', usage: bill(result.usage, false) });
      }
      logCall(kind, opts, started, n, promptChars, { usage: result.usage }, model);
      return Object.assign(outcome, { provider: 'gemini', model: model, usage: bill(result.usage, true) });
    });
  }
  return attempt(1);
}

/* Why a 200 carries nothing usable, or "" when it carries a candidate that finished normally. */
function unusableReason(data) {
  var feedback = data && data.promptFeedback;
  if (feedback && feedback.blockReason) return { code: 'ai-blocked', detail: 'promptFeedback.blockReason ' + feedback.blockReason };
  var candidate = data && data.candidates && data.candidates[0];
  if (!candidate) return { code: 'ai-bad-output', detail: 'no candidate in the response' };
  var reason = String(candidate.finishReason || '');
  if (/^(SAFETY|RECITATION|PROHIBITED_CONTENT|BLOCKLIST|SPII|IMAGE_SAFETY)$/.test(reason)) return { code: 'ai-blocked', detail: 'finishReason ' + reason };
  if (reason === 'MAX_TOKENS') return { code: 'ai-bad-output', detail: 'finishReason MAX_TOKENS (the answer was cut off)' };
  return null;
}

/* Gemini refuses an empty string among a field's choices ("response_schema.properties[goTo].enum[6]: cannot be
   empty", 400), and the routes' schemas use one for "none" — the site editor's goTo, the events side's filters,
   categories and date modes, page generation's mode. So whenever Claude could not answer one of those, the fallback
   was refused too, every time (owner, 10 Nov 2026: "adapt the theme … from this presentation" — Claude answered in
   prose, Gemini refused the request). The empty choice is sent as NONE_CHOICE and turned back into '' in the answer. */
var NONE_CHOICE = '(none)';
function forGemini(schema) {
  if (Array.isArray(schema)) return schema.map(forGemini);
  if (!schema || typeof schema !== 'object') return schema;
  var out = {};
  /* Gemini takes choices only as text: a number field's choices (variants: enum [0]) were refused with a 400, so the
     fallback failed every time (eval of 16 Nov 2026). They are sent as the field's lowest and highest value instead. */
  var numeric = Array.isArray(schema.enum) && schema.enum.length && schema.enum.every(function (v) { return typeof v === 'number'; });
  Object.keys(schema).forEach(function (k) {
    if (k === 'enum' && numeric) {
      out.minimum = Math.min.apply(null, schema.enum); out.maximum = Math.max.apply(null, schema.enum);
      return;
    }
    out[k] = k === 'enum' && Array.isArray(schema.enum) ? schema.enum.map(function (v) { return v === '' ? NONE_CHOICE : v; }) : forGemini(schema[k]);
  });
  return out;
}
function fromGemini(v) {
  if (v === NONE_CHOICE) return '';
  if (Array.isArray(v)) return v.map(fromGemini);
  if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { v[k] = fromGemini(v[k]); });
  return v;
}

function callGeminiJson(prompt, schema, opts) {
  opts = opts || {};
  var parts = [{ text: String(prompt) }];
  /* inlineFile, and inlineFiles: the documents a person attached to a chat message (at most MAX_FILES in all) */
  var files = (opts.inlineFile ? [opts.inlineFile] : []).concat(Array.isArray(opts.inlineFiles) ? opts.inlineFiles : []);
  if (files.length > MAX_FILES) throw new Error('callGeminiJson: at most ' + MAX_FILES + ' documents, not ' + files.length + '.');
  files.forEach(function (file) {
    var type = String(file && file.mimeType || '').split(';')[0].trim().toLowerCase();
    /* a caller's mistake, not a user's: images and other binaries are never sent to the model */
    if (INLINE_FILE_TYPES.indexOf(type) === -1) throw new Error('callGeminiJson: inlineFile must be a PDF or plain text, not "' + type + '".');
    parts.push({ inlineData: { mimeType: type, data: file.data } });
  });
  if (opts.images && opts.images.length) {
    if (opts.images.length > MAX_IMAGES) throw new Error('callGeminiJson: at most ' + MAX_IMAGES + ' pictures, not ' + opts.images.length + '.');
    opts.images.forEach(function (image) { parts.push(imagePart(image, 'callGeminiJson')); });
  }
  var generationConfig = { responseMimeType: 'application/json', responseSchema: forGemini(schema) };
  if (opts.maxOutputTokens > 0) generationConfig.maxOutputTokens = opts.maxOutputTokens;

  return call('json', GEMINI_TEXT_MODEL, { contents: [{ parts: parts }], generationConfig: generationConfig }, String(prompt).length, opts, function (data) {
    var bad = unusableReason(data);
    if (bad) return bad;
    var content = data.candidates[0].content;
    var text = ((content && content.parts) || []).filter(function (p) { return p && typeof p.text === 'string' && !p.thought; })
      .map(function (p) { return p.text; }).join('');
    if (!text.trim()) return { code: 'ai-bad-output', detail: 'the candidate had no text' };
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { return { code: 'ai-bad-output', detail: 'the model text was not JSON (' + text.length + ' characters)', answerStart: String(text).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, 300) }; }
    if (!parsed || typeof parsed !== 'object') return { code: 'ai-bad-output', detail: 'the model text was JSON but not an object' };
    return { parsed: fromGemini(parsed) };
  });
}

/* The shapes the picture model can be asked for: the Gemini API's generationConfig.imageConfig.aspectRatio, which
   gemini-2.5-flash-image (the default GEMINI_IMAGE_MODEL) and the newer picture models take. Without it the model
   answers a square (1024 x 1024). Only a caller that names one gets it (opts.aspectRatio, e.g. '16:9' for a wide
   banner); every other call is sent exactly as before. */
var IMAGE_ASPECTS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
/* the reference pictures one picture call may carry beside its words (gemini-2.5-flash-image follows up to three well) */
var MAX_REFERENCES = 3;
/* a reference's label as one plain line: what the caller wrote, else "Reference k:" */
function referenceLabel(image, i) {
  var t = String((image && image.label) || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  return t || 'Reference ' + (i + 1) + ':';
}

function callGeminiImage(prompt, opts) {
  opts = opts || {};
  var parts = [{ text: String(prompt) }];
  /* a picture to change: the model gets it next to the words and answers with the edited picture */
  if (opts.image) parts.push(imagePart(opts.image, 'callGeminiImage'));
  /* reference pictures (lib/picture-refs.js, plan of 16 Nov 2026 §6): each after its own label, so the model knows
     what each is for ("Reference 1, STYLE ONLY: …"); none given, the request is exactly as before */
  if (opts.images && opts.images.length) {
    if (opts.images.length > MAX_REFERENCES) throw new Error('callGeminiImage: at most ' + MAX_REFERENCES + ' reference pictures, not ' + opts.images.length + '.');
    opts.images.forEach(function (image, i) {
      parts.push({ text: referenceLabel(image, i) });
      parts.push(imagePart(image, 'callGeminiImage'));
    });
  }
  var aspect = IMAGE_ASPECTS.indexOf(opts.aspectRatio) !== -1 ? opts.aspectRatio : '';
  function bodyFor(withAspect) {
    var generationConfig = { responseModalities: ['IMAGE'] };
    if (withAspect) generationConfig.imageConfig = { aspectRatio: aspect };
    return { contents: [{ parts: parts }], generationConfig: generationConfig };
  }
  function read(data) {
    var bad = unusableReason(data);
    if (bad) return bad;
    var content = data.candidates[0].content;
    var image = ((content && content.parts) || []).filter(function (p) { return p && p.inlineData && p.inlineData.data; })[0];
    if (!image) return { code: 'ai-bad-output', detail: 'the candidate had no image' };
    return { mimeType: image.inlineData.mimeType || 'image/png', base64: image.inlineData.data };
  }
  var first = call('image', GEMINI_IMAGE_MODEL, bodyFor(!!aspect), String(prompt).length, opts, read);
  if (!aspect) return first;
  /* A picture model that does not know the setting (GEMINI_IMAGE_MODEL set to an older one) refuses the request
     with a 400, which is not billed: it is asked once more without it, and answers a square picture. */
  return first.then(function (r) {
    return r && r.code === 'ai-rejected' ? call('image', GEMINI_IMAGE_MODEL, bodyFor(false), String(prompt).length, opts, read) : r;
  });
}

module.exports = { callGeminiJson, callGeminiImage, GEMINI_TEXT_MODEL, GEMINI_IMAGE_MODEL, FAILURES, failure, DEFAULT_TIMEOUT_MS, RETRY_PAUSE_MS, IMAGE_TYPES, MAX_IMAGES, MAX_REFERENCES, IMAGE_ASPECTS, forGemini, fromGemini, NONE_CHOICE };
