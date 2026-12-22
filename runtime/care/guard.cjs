'use strict';
// Only expose blocked file names and pause status, never the contents of the vault.
const fs=require('node:fs'), p=require('node:path'), os=require('node:os');
const dir=p.join(os.homedir(),'.skillrelay');
const v=require(p.join(dir,'vault.cjs'));
const state=v.readDoc(p.join(dir,'skill-learning.bin'),'skill-learning/v1');
if (state.version !== undefined && state.version !== 1) throw Error('Unknown learning state');
const cloud=v.readDoc(p.join(v.repo,'skills.bin'),'skills');
const base=v.readDoc(p.join(dir,'base.bin'),'baseline');
const blocked=new Set(Object.values(state.items||{}).map(x=>x.name));
const conflicts=JSON.parse(fs.readFileSync(p.join(dir,'conflicts.json'),'utf8'));
for(const key of conflicts) blocked.add(key.split('/')[0]);
const name=process.argv[2]; if(fs.existsSync(p.join(dir,'cloud-conflicts.json')) && JSON.parse(fs.readFileSync(p.join(dir,'cloud-conflicts.json'),'utf8')).length)blocked.add(name);
if(!/^[a-z0-9-]+$/.test(name)) throw Error('invalid name');
const key=name+'/SKILL.md';
const data=fs.readFileSync(p.join(v.home,'.codex','skills',name,'SKILL.md')).toString('base64');
if (cloud[key]!==data || base[key]!==v.mac(data)) blocked.add(name);
console.log(JSON.stringify({paused:!!state.paused,blocked:blocked.has(name)}));
