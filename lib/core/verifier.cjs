const fs = require('fs');
const path = require('path');
const https = require('https');
const { classify } = require('./policy.cjs');

function parseEnv(filePath) {
    if (!fs.existsSync(filePath)) return {};
    const env = {};
    for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
        if (!match) continue;
        let value = (match[2] || '').split(/\s+#/)[0].trim();
        if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
        env[match[1]] = value;
    }
    return env;
}

/**
 * Compare variables used in source against .env and .env.example in `dir`.
 */
function audit(dir, sourceVars) {
    const current = parseEnv(path.join(dir, '.env'));
    const example = parseEnv(path.join(dir, '.env.example'));
    const missingFromEnv = [];
    const missingFromAll = [];
    for (const key in example) {
        if (!(key in current)) missingFromEnv.push({ key, type: classify(key), class: 'expected but unset' });
    }
    for (const key of sourceVars || []) {
        if (!(key in current) && !(key in example)) missingFromAll.push({ key, type: classify(key), class: 'undocumented risk' });
    }
    return { missingFromEnv, missingFromAll, activeEnv: current, exampleEnv: example };
}

/**
 * Verify a Stripe Secret Key by pinging the Stripe API.
 * This is the 'High Fidelity' standard for credential auditing.
 */
async function verifyStripeKey(key) {
    return new Promise((resolve) => {
        const options = {
            hostname: 'api.stripe.com',
            port: 443,
            path: '/v1/accounts',
            method: 'GET',
            auth: `${key}:`
        };

        const req = https.request(options, (res) => {
            if (res.statusCode === 200) {
                resolve({ status: 'ACTIVE', message: 'Credential is LIVE and EXPOSED.' });
            } else {
                resolve({ status: 'INACTIVE', message: 'Credential failed verification.' });
            }
        });

        req.on('error', (e) => {
            resolve({ status: 'ERROR', message: `Verification error: ${e.message}` });
        });

        req.end();
    });
}

module.exports = { audit, parseEnv, verifyStripeKey };
