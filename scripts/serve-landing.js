/**
 * 落地页静态预览（零依赖）
 * 用法：node scripts/serve-landing.js [port]
 * 默认 http://127.0.0.1:8080 指向 landing/
 */
const http = require('http')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..', 'landing')
const PORT = Number(process.argv[2] || process.env.LANDING_PORT || 8080)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
}

const server = http.createServer(function (req, res) {
  var urlPath = decodeURIComponent(String(req.url || '/').split('?')[0])
  if (urlPath === '/mockup-version.json') {
    var version = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ version: version }))
    return
  }
  if (urlPath.endsWith('/')) { urlPath += 'index.html' }
  var file = path.normalize(path.join(ROOT, urlPath))
  if (!file.startsWith(ROOT)) {
    res.writeHead(403)
    res.end('Forbidden')
    return
  }
  if (path.extname(file).toLowerCase() === ".mp4") {
    serveVideo(req, res, file)
    return
  }
  fs.readFile(file, function (err, buf) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found: ' + urlPath)
      return
    }
    var ext = path.extname(file).toLowerCase()
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream' })
    res.end(buf)
  })
})

// Native players request byte ranges for metadata and seeking.
function serveVideo (req, res, file) {
  fs.stat(file, function (err, stat) {
    if (err || !stat.isFile()) {
      res.writeHead(404).end()
      return
    }
    const size = stat.size
    const headers = { 'Content-Type': TYPES['.mp4'], 'Accept-Ranges': 'bytes' }
    let start = 0
    let end = size - 1
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
      if (match && match[1]) {
        start = Number(match[1])
        if (match[2]) end = Math.min(end, Number(match[2]))
      } else if (match && match[2]) {
        start = Math.max(0, size - Number(match[2]))
      }
      if (!match || (!match[1] && !match[2]) || start > end) {
        res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + size }).end()
        return
      }
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
    }
    headers['Content-Length'] = end - start + 1
    res.writeHead(req.headers.range ? 206 : 200, headers)
    if (req.method === 'HEAD' || !size) {
      res.end()
      return
    }
    const stream = fs.createReadStream(file, { start, end })
    stream.on('error', () => res.destroy())
    res.on('close', () => stream.destroy())
    stream.pipe(res)
  })
}

server.listen(PORT, '127.0.0.1', function () {
  console.log('[landing] http://127.0.0.1:' + PORT + ' → ' + ROOT)
})
