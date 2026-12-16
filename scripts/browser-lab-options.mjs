/** Shared CLI/environment contract; no filesystem or server side effects. */
import {resolve} from 'node:path';
import {parseBase15Mode} from './scenario-batch-policy.mjs';

export const LAB_USAGE=`Uso: node scripts/browser-lab.mjs [base.sqlite] [opciones]
  --ancients           Activar el modo de juego local experimental.
  --candidate          Activar el candidato local y exigir el lote básico de 15.
  --scenarios DIR      Directorio privado de escenarios; implica --ancients.
  --db FILE            Base SQLite (alternativa al argumento posicional).
  --port PORT          Puerto loopback, 1024–65535 (por defecto 8788).
  --check              Validar catálogo y base existente sin arrancar ni crear datos.
  --help               Mostrar esta ayuda.
Las opciones explícitas de ruta y puerto prevalecen sobre el entorno.
El modo estricto del entorno no puede desactivarse mediante las opciones.
Solo 127.0.0.1. No publicar este laboratorio en una red.`;

export function parseBrowserLabArgs(args,env=process.env){
  if(!Array.isArray(args))throw Error('INVALID_LAB_ARGUMENTS');
  if(args.length===1&&args[0]==='--help')return {help:true};
  const seen=new Set(),values={};let positional;
  const fail=reason=>{throw Error(reason+'\n'+LAB_USAGE);};
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(typeof arg!=='string'||!arg.trim())fail('INVALID_LAB_ARGUMENT');
    if(!arg.startsWith('-')){
      if(positional!==undefined)fail('DUPLICATE_DATABASE_PATH');
      positional=arg;continue;
    }
    if(!['--ancients','--candidate','--scenarios','--db','--port','--check'].includes(arg))
      fail('UNKNOWN_LAB_OPTION: '+arg);
    if(seen.has(arg))fail('DUPLICATE_LAB_OPTION: '+arg);
    seen.add(arg);
    if(['--scenarios','--db','--port'].includes(arg)){
      const value=args[++i];
      if(typeof value!=='string'||!value.trim()||value.startsWith('-'))fail('MISSING_LAB_OPTION_VALUE: '+arg);
      values[arg]=value;
    }
  }
  if(seen.has('--ancients')&&seen.has('--candidate'))fail('CONFLICTING_LAB_MODES');
  if(positional!==undefined&&seen.has('--db'))fail('DUPLICATE_DATABASE_PATH');
  const rawPort=values['--port']??env.CCW_LAB_PORT??'8788';
  const port=Number(rawPort);
  if(!/^\d+$/.test(rawPort)||!Number.isSafeInteger(port)||port<1024||port>65535)
    fail('CCW_LAB_PORT debe ser un puerto válido entre 1024 y 65535');
  const envStrict=parseBase15Mode(env.CCW_ANCIENTS_EXPECT_BASE_15);
  const expectBase15=envStrict||seen.has('--candidate');
  const ancientsBrowserLab=env.CCW_ANCIENTS_BROWSER_LAB==='1'||seen.has('--ancients')||
    seen.has('--candidate')||seen.has('--scenarios');
  const rawDir=values['--scenarios']??env.CCW_ANCIENTS_SCENARIO_DIR;
  if(rawDir!==undefined&&!rawDir.trim())fail('INVALID_SCENARIO_DIRECTORY');
  if(rawDir!==undefined&&!ancientsBrowserLab)fail('CCW_ANCIENTS_SCENARIO_DIR requiere modo Ancients');
  if(expectBase15&&!ancientsBrowserLab)fail('CCW_ANCIENTS_EXPECT_BASE_15 requiere modo Ancients');
  if(expectBase15&&rawDir===undefined)fail('SCENARIO_BASE_15_DIRECTORY_REQUIRED');
  return {help:false,check:seen.has('--check'),port,file:resolve(values['--db']??positional??'.local-data/browser-lab.sqlite'),
    ancientsBrowserLab,expectBase15,scenarioDir:rawDir===undefined?undefined:resolve(rawDir)};
}
