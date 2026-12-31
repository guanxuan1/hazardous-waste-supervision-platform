// Browser preview uses the host-only HttpOnly cookie. WeChat keeps its cookie in memory only.
const base = 'http://127.0.0.1:18850/api/v1/'
let cookie = ''
function api(path, data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: base + path, method: data ? 'POST' : 'GET', data, timeout: 18000,
      header: { 'Content-Type':'application/json', ...(cookie ? { Cookie:cookie } : {}) },
      success(res) {
        const { statusCode, data:body, header = {} } = res
        if (statusCode === 401 || path === 'account/logout') cookie = ''
        if (statusCode !== 200 || !body || body.code !== '0') {
          const error = new Error(body && body.message || '平台请求失败，请刷新后重试')
          error.status = statusCode
          reject(error)
          return
        }
        if (path === 'account/login' || path === 'account/workspace-login' || path === 'account/driver-login') {
          const raw = (res.cookies || []).join(';') + ';' + (header['Set-Cookie'] || header['set-cookie'] || '')
          const found = raw.match(/WASTE_SESSION=[^;,\s]+/)
          cookie = found ? found[0] : ''
        }
        resolve(body.data)
      },
      fail() { reject(new Error('连接失败，请核对东莞测试版是否正在运行，再刷新任务。')) }
    })
  })
}
module.exports = {api}
