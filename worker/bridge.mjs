// Данные задачи приходят по stdin. Суммы и идентификаторы не попадают в командную строку ОС.
let input = ''
for await (const part of process.stdin) input += part
process.argv = [process.execPath, 'tgcloud', 'run', 'tasks/recognize', input]
await import('../node_modules/@tgcloud/cli/bin/tgcloud.js')
