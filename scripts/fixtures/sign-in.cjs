const assert = require('node:assert/strict')
const { readFile } = require('node:fs/promises')

// The browser checks use an explicitly selected temporary test instance and its issued credentials.
module.exports = async function signIn(page, url) {
  const { origin } = new URL(url)
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
  const file = process.env.WASTE_TEST_ACCOUNTS
  assert.ok(file, 'Set WASTE_TEST_ACCOUNTS to the temporary test server’s platform-*.txt file')
  const row = (await readFile(file, 'utf8')).split(/\r?\n/).find(line => line.startsWith('demo00\t'))
  assert.ok(row, 'Missing demo administrator in the temporary fixture')
  const response = await page.request.post(origin + '/api/v1/account/login', {
    data: { account: 'demo00', password: row.split('\t')[1] },
    maxRedirects: 0,
  })
  assert.equal(response.status(), 200, 'Test login failed')
  assert.equal((await response.json()).data.user.role, '演示管理员')
}
