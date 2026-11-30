// arranca a la vez la página (vite) y el servidor local, y los cierra juntos
import { spawn } from 'node:child_process'

const run = (script) => spawn('npm', ['run', script], { stdio: 'inherit', shell: true })
const parts = [run('api'), run('web')]
const stop = () => parts.forEach((p) => p.kill())
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
parts.forEach((p) => p.on('exit', stop))
