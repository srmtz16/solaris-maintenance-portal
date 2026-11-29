import test from 'node:test';
import assert from 'node:assert/strict';
import {capacityKwp,synchronizeReportDetails} from '../lib/energy-report-profile.ts';
import {validateReportDetails,reportPerformance} from '../lib/energy-report-design.ts';

const original={client:'Cliente anterior',location:'Ubicación anterior',modules:'10',equipment:'Equipo anterior',capacity:'5.55 kWp',expectedDaily:24.97,reference:'Calculado por capacidad instalada',technician:'Técnico',systemType:'Interconectado',interpretation:'Texto **revisado**',measurementSource:'Fuente indicada',economics:undefined};
const profile={systemCode:'FV-0001',client:'Cliente actual',location:'Ubicación actual',numPanels:10,panelPowerW:545,equipment:'Marca / Inversor'};
const snapshot={reportDetails:original,options:{interval:60},daily:Array.from({length:16},()=>({count:24})),totals:{production:345.46},rows:[],errors:[],warnings:[]};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('current installation replaces all linked metadata while preserving authored fields',()=>{
 const before=structuredClone(original),d=synchronizeReportDetails(original,profile,'FV-0001');
 assert.equal(d.client,profile.client);assert.equal(d.location,profile.location);assert.equal(d.capacity,'5.45 kWp');assert.equal(d.modules,'10');assert.equal(d.equipment,profile.equipment);
 for(const key of ['technician','systemType','interpretation','measurementSource'])assert.equal(d[key],original[key]);
 assert.deepEqual(original,before);
});
test('capacity changes recalculate the daily reference, period, difference and percentage',()=>{
 const d=synchronizeReportDetails(original,profile,'FV-0001');
 const p=reportPerformance({...snapshot,reportDetails:d});
 close(d.expectedDaily,24.97/5.55*5.45);close(p.expected,24.97/5.55*5.45*16);
 close(p.compliance,345.46/p.expected*100);close(p.difference,345.46-p.expected);
 assert.equal(p.compliance.toFixed(1),'88.1');assert.equal(snapshot.totals.production,345.46);
});
test('refreshing or changing capacity repeatedly never compounds the adjustment',()=>{
 const first=synchronizeReportDetails(original,profile,'FV-0001');
 assert.deepEqual(synchronizeReportDetails(first,profile,'FV-0001'),first);
 const next=synchronizeReportDetails(first,{...profile,panelPowerW:620},'FV-0001');
 close(next.expectedDaily,24.97/5.55*6.2);
 assert.equal(synchronizeReportDetails(next,{...profile,panelPowerW:555},'FV-0001').expectedDaily,24.97);
});
test('fixed manual references never change with installed capacity',()=>{
 const d=synchronizeReportDetails({...original,referenceMode:'manual'},profile,'FV-0001');
 assert.equal(d.expectedDaily,24.97);assert.equal(d.referenceBasis,undefined);
 const unrelated=synchronizeReportDetails({...original,reference:'Simulación validada'},profile,'FV-0001');
 assert.equal(unrelated.expectedDaily,24.97);assert.equal(unrelated.referenceMode,'manual');
});
test('missing capacity does not retain an obsolete performance percentage',()=>{
 const d=synchronizeReportDetails(original,{...profile,panelPowerW:null},'FV-0001');
 assert.equal(d.capacity,'');assert.equal(d.expectedDaily,null);
 assert.equal(reportPerformance({...snapshot,reportDetails:d}).compliance,null);
 close(synchronizeReportDetails(d,profile,'FV-0001').expectedDaily,24.97/5.55*5.45);
});
test('new reports do not invent a reference or a factor',()=>{
 const d=synchronizeReportDetails(undefined,profile,'FV-0001');
 assert.equal(d.client,'Cliente actual');assert.equal(d.capacity,'5.45 kWp');assert.equal(d.expectedDaily,null);assert.equal(d.referenceBasis,undefined);
});
test('mismatched systems are rejected and partial measurements keep their existing guard',()=>{
 assert.throws(()=>synchronizeReportDetails(original,profile,'FV-0002'));
 const d=synchronizeReportDetails(original,profile,'FV-0001');
 assert.equal(reportPerformance({...snapshot,reportDetails:d,daily:[{count:23}]}).compliance,null);
});
test('stored reference basis survives validation; nonfinite and malformed values are rejected',()=>{
 const d=synchronizeReportDetails(original,profile,'FV-0001');
 assert.deepEqual(validateReportDetails(d).referenceBasis,d.referenceBasis);
 for(const v of [null,{},[],{capacityKwp:0,dailyKwh:25},{capacityKwp:5,dailyKwh:Infinity}])assert.throws(()=>validateReportDetails({...original,referenceBasis:v}));
 assert.throws(()=>validateReportDetails({...original,referenceMode:'anything'}));
 assert.equal(capacityKwp('5,45 kWp'),5.45);assert.equal(capacityKwp('Sin configurar'),null);assert.equal(capacityKwp('555 W'),null);
});
