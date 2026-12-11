// Checks only the browser-to-Flask API bridge; scheduling logic stays in Python.
const assert = require('assert');
const api = require('../site/scheduler.js');

async function main() {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({url, options});
    return {
      ok: true,
      status: 200,
      json: async () => ({ok:true, result:'python'})
    };
  };

  try {
    const simulation = {processes:[{pid:'B1',arrival:0,burst:6}],algorithm:'FCFS',quantum:null};
    const simulated = await api.simulate(simulation);
    assert.strictEqual(simulated.result, 'python');
    assert.strictEqual(calls[0].url, '/api/simulate');
    assert.strictEqual(calls[0].options.method, 'POST');
    assert.strictEqual(calls[0].options.headers['Content-Type'], 'application/json');
    assert.deepStrictEqual(JSON.parse(calls[0].options.body), simulation);

    const comparison = {processes:[{pid:'B1',arrival:0,burst:6}],quantum:4};
    await api.compare(comparison);
    assert.strictEqual(calls[1].url, '/api/compare');
    assert.deepStrictEqual(JSON.parse(calls[1].options.body), comparison);
    console.log('ok same-origin simulate and compare requests');

    global.fetch = async () => ({
      ok: false,
      status: 400,
      json: async () => ({ok:false,error:'bad input'})
    });
    await assert.rejects(api.simulate(simulation), /bad input/);
    console.log('ok API error response');
  } finally {
    global.fetch = originalFetch;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
