'use strict';
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {AUDIO_FORMATS}=require('../collector-v11/ai/provider-openai-transcription');
const execFileAsync=promisify(execFile);

async function probeAudioDurationSeconds(audio,contentType,{ffprobePath=process.env.FFPROBE_PATH||'ffprobe',timeoutMs=10_000,execFileImpl=execFileAsync}={}){
  if(!Buffer.isBuffer(audio)||audio.length===0)throw Object.assign(new TypeError('Fișierul audio este gol.'),{status:400});
  const mime=String(contentType||'').split(';')[0].trim().toLowerCase();
  const extension=AUDIO_FORMATS[mime];
  if(!extension)throw Object.assign(new Error('Format audio neacceptat.'),{status:415});
  const directory=await mkdtemp(path.join(tmpdir(),'collector-audio-'));
  const file=path.join(directory,'recording.'+extension);
  try{
    await writeFile(file,audio,{mode:0o600,flag:'wx'});
    const result=await execFileImpl(ffprobePath,[
      '-v','error','-show_entries','format=duration',
      '-of','default=noprint_wrappers=1:nokey=1',file
    ],{timeout:timeoutMs,maxBuffer:1024});
    const seconds=Number(String(result.stdout||'').trim());
    if(!Number.isFinite(seconds)||seconds<=0||seconds>7200){
      throw Object.assign(new Error('Durata audio nu a putut fi verificată.'),{status:422});
    }
    return seconds;
  }catch(error){
    if(error?.status)throw error;
    throw Object.assign(new Error('Durata audio nu a putut fi verificată în siguranță.'),{status:422});
  }finally{
    await rm(directory,{recursive:true,force:true}).catch(()=>{});
  }
}
module.exports={probeAudioDurationSeconds};
