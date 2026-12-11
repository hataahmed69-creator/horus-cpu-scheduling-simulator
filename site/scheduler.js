/* Same-origin API client. Scheduling runs in Python in web_app.py. */
(function (root) {
  'use strict';

  async function postJson(path, payload) {
    var response;
    try {
      response = await root.fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'same-origin'
      });
    } catch (error) {
      throw new Error('تعذر الاتصال بخادم Python. شغّل python web_app.py ثم افتح http://127.0.0.1:5000.');
    }

    var body;
    try {
      body = await response.json();
    } catch (error) {
      throw new Error('تعذر قراءة استجابة الخادم. افتح الواجهة من عنوان Flask الذي يطبعه التطبيق.');
    }

    if (!response.ok || body.ok === false) {
      var detail = body.errors && body.errors.length ? body.errors.join('\n') : body.error;
      throw new Error(detail || ('تعذر تنفيذ الطلب (' + response.status + ').'));
    }
    return body;
  }

  var api = Object.freeze({
    simulate: function (payload) {
      return postJson('/api/simulate', payload);
    },
    compare: function (payload) {
      return postJson('/api/compare', payload);
    }
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.HorusApi = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
