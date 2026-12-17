/** Direct TLS staging on a private host only; never fronts the public Internet. */
import {readFileSync} from 'node:fs';
import {openSqliteComposition} from '../packages/sqlite-store/sqlite.mjs';
import {createAncientsPilotGateway} from '../packages/local-api/gateway.mjs';
import {loadAncientsScenarioDirectory} from './scenario-import.mjs';

let services;
try {
  const [file,directory,certFile,keyFile,portValue]=process.argv.slice(2);
  if(process.argv.length!==7||![file,directory,certFile,keyFile].every(Boolean)||
     !/^\d{1,5}$/.test(portValue)||Number(portValue)<1024||Number(portValue)>65535)
    throw Error('Uso: node scripts/ancients-pilot-local.mjs BASE.sqlite ESCENARIOS CERT.pem CLAVE.pem PUERTO');
  const port=Number(portValue);
  const browser={origin:'https://127.0.0.1:'+port};
  const ancientsScenarioCatalog=loadAncientsScenarioDirectory(directory,{expectBase15:true});
  const tls={cert:readFileSync(certFile),key:readFileSync(keyFile)};
  services=openSqliteComposition({file,existingOnly:true});
  const server=createAncientsPilotGateway({...services,browser,ancientsScenarioCatalog},tls);
  server.once('error',error=>{
    console.error('Error al iniciar el piloto local:',error.code??'TLS');
    services.close();
    process.exitCode=1;
  });
  const stop=()=>{server.close(()=>services.close());server.closeAllConnections();};
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  server.listen(port,'127.0.0.1',()=>console.log('Piloto local HTTPS: '+browser.origin));
} catch (error) {
  services?.close();
  console.error(error.message);
  process.exitCode=1;
}
