import {cpSync,existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
const lock=JSON.parse(readFileSync(join(root,'toolchain.lock.json'),'utf8'));
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Package on Windows x64 with the verified runtime');
if(process.versions.node!==lock.node)throw Error(`Expected Node ${lock.node}, found ${process.versions.node}`);
if(!/^\d+\.\d+\.\d+$/.test(pkg.version))throw Error('Expected a numeric release version');
const runtimeLicense=join(dirname(process.execPath),'LICENSE');
if(!existsSync(runtimeLicense))throw Error('Official Node runtime LICENSE missing beside node.exe');
const name=`ELYN-v${pkg.version}-windows-x64`;
const output=join(root,'release','stage',name);
rmSync(output,{recursive:true,force:true});mkdirSync(join(output,'runtime'),{recursive:true});
cpSync(process.execPath,join(output,'runtime','node.exe'));
cpSync(runtimeLicense,join(output,'runtime','NODE-LICENSE.txt'));
for(const dir of ['compiler','cli'])cpSync(join(root,'dist',dir),join(output,'dist',dir),{recursive:true});
for(const dir of ['examples','docs'])cpSync(join(root,dir),join(output,dir),{recursive:true});
mkdirSync(join(output,'scripts'),{recursive:true});
for(const name of ['setup-llvm.ps1','verify-example.mjs'])cpSync(join(root,'scripts',name),join(output,'scripts',name));
cpSync(join(root,'toolchain.lock.json'),join(output,'toolchain.lock.json'));
for(const name of ['elyn.cmd','elyn-setup-llvm.cmd','elyn-example.cmd','user-path.ps1','README.txt']){
  const content=readFileSync(join(root,'packaging','windows',name),'utf8').replace(/\r?\n/g,'\r\n');
  writeFileSync(join(output,name),content);
}
writeFileSync(join(output,'package.json'),JSON.stringify({name:pkg.name,version:pkg.version,type:'module',author:pkg.author},null,2)+'\n');
writeFileSync(join(output,'BUILD-INFO.json'),JSON.stringify({version:pkg.version,node:process.versions.node,platform:process.platform,arch:process.arch,commit:process.env.GITHUB_SHA??null},null,2)+'\n');
console.log(output);
