// Временный модуль только для tgcloud run. Исключаем публикацию служебных данных.
import {readFileSync,writeFileSync} from 'node:fs'
const names=['app','income','expense','balance','history','help','language','guide','commands','back','confirm','cancel']
const files=names.map(name=>readFileSync('Spark-3D/webm/'+name+'.webm','base64'))
const body=`import {api,InputFile} from 'sdk'
const files=${JSON.stringify(files)}
function bytes(data){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
 const result=new Uint8Array(Math.floor(data.replace(/=+$/,'').length*6/8))
 let bits=0,value=0,pos=0
 for(const ch of data){
 if(ch==='=')break
 value=(value<<6)|alphabet.indexOf(ch)
 bits+=6
 if(bits>=8){bits-=8;result[pos++]=(value>>bits)&255}
 }
 return result
}
export default async function({owner,start,end}){
 if((await api.getMe({})).username!=='pullarimagent')throw Error('wrong bot')
 const ids=[]
 for(let i=start;i<end;i++){
 const sticker=new InputFile(bytes(files[i]),'spark'+i+'.webm',{type:'video/webm'})
 const uploaded=await api.uploadStickerFile({user_id:owner,sticker_format:'video',sticker})
 ids.push(uploaded.file_id)
 }
 return ids
}`
writeFileSync('tgcloud/tasks/uploadSpark.js',body)
