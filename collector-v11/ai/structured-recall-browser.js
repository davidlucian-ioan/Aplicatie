(function(root){'use strict';
function normalizeName(value){return String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[’']/g,"'").replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
function tokenize(query){return normalizeName(query).split(' ').filter(term=>term.length>=2)}
function entityRelevance(entity,terms,query){
 const attributes=entity.attributes&&typeof entity.attributes==='object'?entity.attributes:{},aliases=Array.isArray(attributes.aliases)?attributes.aliases:[];
 const values=Object.entries(attributes).filter(([name])=>name!=='aliases').flatMap(([,value])=>Array.isArray(value)?value:[value]);
 const name=normalizeName(entity.name||''),hay=normalizeName([entity.name,entity.type,...values,...aliases].join(' '));let score=0;
 for(const term of terms){if(name===term)score+=18;else if(name.startsWith(term))score+=10;else if(name.includes(term))score+=7;else if(hay.includes(term))score+=3;}
 const normalizedQuery=normalizeName(query);if(normalizedQuery&&name===normalizedQuery)score+=40;else if(normalizedQuery&&name.includes(normalizedQuery))score+=20;
 return score;
}
function detectTemporalAttributeDiagnostics(entities){
 const diagnostics=[];
 for(const entity of entities){
  const history=entity.attributeHistory&&typeof entity.attributeHistory==='object'?entity.attributeHistory:{};
  for(const [name,rows] of Object.entries(history)){
   if(!Array.isArray(rows))continue;
   const active=rows.filter(row=>row&&typeof row==='object'&&!row.correctedByEventId);
   const distinct=new Map();
   for(const row of active){const key=JSON.stringify(row.value);if(!distinct.has(key))distinct.set(key,row);}
   if(distinct.size<2)continue;
   const values=[...distinct.values()];
   const dates=values.map(row=>String(row.validAt||'').slice(0,10));
   const temporalSeparated=dates.every(Boolean)&&new Set(dates).size===dates.length;
   diagnostics.push({kind:'temporal_attribute_diagnostic',sourceId:'attribute-diagnostic:'+entity.id+':'+name,entityId:entity.id,entityName:entity.name,name,classification:temporalSeparated?'temporal_change':'potential_conflict',currentValue:entity.attributes?.[name]??null,values:values.slice(0,10).map(row=>({value:row.value,validAt:row.validAt||null,at:row.at||null,certainty:row.certainty||'unknown',eventId:row.eventId||null})),correctedRecordsExcluded:rows.filter(row=>row?.correctedByEventId).length});
  }
 }
 return diagnostics;
}
function evidenceRank(row){switch(row.kind){case'temporal_attribute_diagnostic':return 550;case'task':return 1000;case'entity':return 900+(Number(row.relevance)||0);case'relation':return 700+(Number(row.relevance)||0);case'event':return 600+(Number(row.relevance)||0);case'attribute':return 500+(Number(row.relevance)||0);case'historical_attribute':case'historical_relation_attribute':return 400+(Number(row.relevance)||0);case'event_attribute':return 300+(Number(row.relevance)||0);case'linked_entity':return 200+(Number(row.relevance)||0);default:return 0;}}
const MAX_RESULTS=100;
function normalizeLimit(value){
 const requested=value===undefined||value===null?30:Number(value);
 if(!Number.isFinite(requested))throw new TypeError('Recall limit must be a finite number');
 return Math.min(MAX_RESULTS,Math.max(1,Math.floor(requested)));
}
function parseTimeBound(value,label){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||!value.trim())throw new TypeError(label+' must be a valid date string');
 const parsed=Date.parse(value);
 if(!Number.isFinite(parsed))throw new TypeError(label+' must be a valid date string');
 return parsed;
}
function eventEntityRefs(event){
 const payload=event?.payload||{},entityIds=payload.entityIds&&typeof payload.entityIds==='object'&&!Array.isArray(payload.entityIds)?Object.values(payload.entityIds):[];
 const linked=Array.isArray(payload.linkedEntityIds)?payload.linkedEntityIds:[];
 const operations=Array.isArray(event?.operations)?event.operations:[];
 return new Set([payload.entityId,...entityIds,...linked,...operations.flatMap(operation=>[operation?.target,operation?.data?.entityId,operation?.data?.sourceId,operation?.data?.targetId,operation?.data?.populationId])].filter(value=>typeof value==='string'&&value.length>0));
}
function searchStructuredMemory(state,query,{limit=30,from=null,to=null}={}){
 if(!state||typeof state!=='object')throw new TypeError('State required');
 const terms=tokenize(query);if(!terms.length)return {entities:[],tasks:[],relations:[],events:[],attributes:[],historicalAttributes:[],eventAttributes:[],evidence:[]};
 const boundedLimit=normalizeLimit(limit),fromTime=parseTimeBound(from,'from'),toTime=parseTimeBound(to,'to');
 if(fromTime!==null&&toTime!==null&&fromTime>toTime)throw new RangeError('from must be earlier than or equal to to');
 const entities=Array.isArray(state.entities)?state.entities:[],relations=Array.isArray(state.relations)?state.relations:[],events=Array.isArray(state.events)?state.events:[],eventAttributes=Array.isArray(state.eventAttributes)?state.eventAttributes:[];
 const matched=entities.map(entity=>({entity,relevance:entityRelevance(entity,terms,query)})).filter(row=>row.relevance>0).sort((a,b)=>b.relevance-a.relevance||String(a.entity.name||'').localeCompare(String(b.entity.name||''))).map(row=>row.entity);
 const relevanceByEntity=new Map(entities.map(entity=>[entity.id,entityRelevance(entity,terms,query)]));
 const directIds=new Set(matched.map(entity=>entity.id));
 const eventAttributeMatches=eventAttributes.filter(attribute=>terms.some(term=>normalizeName([attribute.name,attribute.value].join(' ')).includes(term)));
 const eventAttributeIds=new Set(eventAttributeMatches.map(attribute=>attribute.eventId));

 const matchingEvents=events.filter(event=>{
  const timestamp=Date.parse(event.timestamp||'');
  if(fromTime!==null&&(!Number.isFinite(timestamp)||timestamp<fromTime))return false;
  if(toTime!==null&&(!Number.isFinite(timestamp)||timestamp>toTime))return false;
  return eventAttributeIds.has(event.id)||terms.some(term=>normalizeName(JSON.stringify({payload:event.payload,operations:event.operations})).includes(term));
 });
 const eventSeedIds=new Set(matchingEvents.flatMap(event=>[...eventEntityRefs(event)]));
 const seedIds=new Set([...directIds,...eventSeedIds]);
 const MAX_GRAPH_HOPS=2,MAX_GRAPH_ENTITIES=50,MAX_GRAPH_RELATIONS=100;
 const entityById=new Map(entities.map(entity=>[entity.id,entity]));
 const relationIsInWindow=relation=>{
  const start=Date.parse(relation.startedAt||relation.createdAt||''),end=Date.parse(relation.endedAt||'');
  if(toTime!==null&&Number.isFinite(start)&&start>toTime)return false;
  if(fromTime!==null&&Number.isFinite(end)&&end<fromTime)return false;
  return true;
 };
 const graphRelations=relations.filter(relationIsInWindow).slice().sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const expandedIds=new Set(seedIds),depthByEntity=new Map([...seedIds].map(id=>[id,0])),pathByEntity=new Map([...seedIds].map(id=>[id,[]]));
 const relevantRelations=[],relationDepth=new Map(),relationPath=new Map();
 let frontier=new Set(seedIds);
 for(let depth=1;depth<=MAX_GRAPH_HOPS&&frontier.size&&expandedIds.size<MAX_GRAPH_ENTITIES&&relevantRelations.length<MAX_GRAPH_RELATIONS;depth++){
  const nextFrontier=new Set();
  for(const relation of graphRelations){
   if(relevantRelations.some(item=>item.id===relation.id))continue;
   if(![relation.sourceId,relation.targetId].some(id=>frontier.has(id)))continue;
   if(relevantRelations.length>=MAX_GRAPH_RELATIONS)break;
   relevantRelations.push(relation);relationDepth.set(relation.id,depth);
   const anchor=[relation.sourceId,relation.targetId].find(id=>frontier.has(id));
   relationPath.set(relation.id,[...(pathByEntity.get(anchor)||[]),relation.id]);
   for(const endpoint of [relation.sourceId,relation.targetId]){
    if(expandedIds.has(endpoint)||expandedIds.size>=MAX_GRAPH_ENTITIES)continue;
    expandedIds.add(endpoint);depthByEntity.set(endpoint,depth);
    pathByEntity.set(endpoint,[...(pathByEntity.get(anchor)||[]),relation.id]);nextFrontier.add(endpoint);
   }
  }
  frontier=nextFrontier;
 }
 const relationIdsByEntity=new Map();for(const relation of relevantRelations){for(const endpoint of [relation.sourceId,relation.targetId]){if(!relationIdsByEntity.has(endpoint))relationIdsByEntity.set(endpoint,[]);relationIdsByEntity.get(endpoint).push(relation.id)}}
 const expandedEntities=entities.filter(entity=>expandedIds.has(entity.id));
 const relationEvidence=relevantRelations.map(relation=>({...relation,sourceName:entityById.get(relation.sourceId)?.name||relation.sourceId,targetName:entityById.get(relation.targetId)?.name||relation.targetId,sourceMatched:directIds.has(relation.sourceId),targetMatched:directIds.has(relation.targetId),graphDepth:relationDepth.get(relation.id)||1,graphPath:relationPath.get(relation.id)||[relation.id],certainty:relation.attributes?.certainty||relation.certainty||'unknown',history:relation.attributeHistory||{},temporalStatus:relation.endedAt?'ended':'active'}));
 const rankedEvents=events.filter(event=>{
  const timestamp=Date.parse(event.timestamp||'');
  if(fromTime!==null&&(!Number.isFinite(timestamp)||timestamp<fromTime))return false;
  if(toTime!==null&&(!Number.isFinite(timestamp)||timestamp>toTime))return false;
  const refs=eventEntityRefs(event),content=normalizeName(JSON.stringify({payload:event.payload,operations:event.operations}));
  return [...expandedIds].some(id=>refs.has(id))||eventAttributeIds.has(event.id)||terms.some(term=>content.includes(term));
 }).map(event=>{
  const refs=eventEntityRefs(event),content=normalizeName(JSON.stringify({payload:event.payload,operations:event.operations}));
  const textMatch=terms.reduce((score,term)=>score+(content.includes(term)?10:0),0);
  const directEntityMatches=[...refs].filter(id=>directIds.has(id)).length*12;
  const linkedEntityMatches=[...refs].filter(id=>expandedIds.has(id)&&!directIds.has(id)).length*3;
  const attributeMatch=eventAttributeIds.has(event.id)?15:0;
  const timestamp=Date.parse(event.timestamp||'');
  return {event,relevance:textMatch+directEntityMatches+linkedEntityMatches+attributeMatch,timestamp:Number.isFinite(timestamp)?timestamp:0};
 }).sort((a,b)=>b.relevance-a.relevance||b.timestamp-a.timestamp||String(a.event.id).localeCompare(String(b.event.id)))
 .slice(0,boundedLimit);
 const eventRelevanceById=new Map(rankedEvents.map(row=>[row.event.id,row.relevance]));
 const filteredEvents=rankedEvents.map(row=>row.event);
 const attributeRows=expandedEntities.flatMap(entity=>Object.entries(entity.attributes||{}).filter(([name])=>name!=='aliases').map(([name,value])=>{const history=entity.attributeHistory?.[name]||[],latest=Array.isArray(history)?history[history.length-1]:null;return {entityId:entity.id,entityName:entity.name,name,value,history,certainty:latest?.certainty||'unknown',validAt:latest?.validAt||null,eventId:latest?.eventId||null,matched:directIds.has(entity.id),graphDepth:depthByEntity.get(entity.id)||0,graphPath:pathByEntity.get(entity.id)||[],linkedBy:relationIdsByEntity.get(entity.id)||[]}}));
 const historicalAttributeRows=expandedEntities.flatMap(entity=>Object.entries(entity.attributeHistory||{}).flatMap(([name,rows])=>(Array.isArray(rows)?rows:[]).map(row=>({entityId:entity.id,entityName:entity.name,name,value:row.value,at:row.at||null,validAt:row.validAt||null,certainty:row.certainty||'unknown',eventId:row.eventId||null,correctedByEventId:row.correctedByEventId||null,matched:directIds.has(entity.id),graphDepth:depthByEntity.get(entity.id)||0,graphPath:pathByEntity.get(entity.id)||[],linkedBy:relationIdsByEntity.get(entity.id)||[]}))));
 const temporalAttributeDiagnostics=detectTemporalAttributeDiagnostics(expandedEntities);
 const taskRows=matched.filter(entity=>entity.type==='task'&&['reminder','user'].includes(entity.attributes?.taskKind)).map(entity=>{
  const a=entity.attributes||{};
  const dependencies=(relations||[]).filter(relation=>relation.type==='depends_on'&&relation.sourceId===entity.id&&!relation.endedAt);
  const blockedBy=dependencies.map(relation=>entities.find(item=>item.id===relation.targetId)).filter(dependency=>!dependency||dependency.attributes?.status!=='completed').map(dependency=>({taskId:dependency?.id||null,title:dependency?.name||'Task lipsă',status:dependency?.attributes?.status||'missing'}));
  return {id:entity.id,entityId:entity.id,taskKind:a.taskKind,taskId:a.taskId||null,reminderId:a.reminderId||null,title:entity.name,status:a.status||'open',
   dueAt:a.dueAt||null,dueDate:a.dueDate||null,dueTime:a.dueTime||null,timezone:a.timezone||null,priority:a.priority||'normal',
   sourceId:a.sourceId||null,scheduleState:a.scheduleState||null,successorReminderId:a.successorReminderId||null,successorTaskId:a.successorTaskId||null,successorDueAt:a.successorDueAt||null,
   dependencyIds:dependencies.map(relation=>relation.targetId),blockedBy};
 });
 const visibleEntities=expandedEntities.filter(entity=>!(entity.type==='task'&&['reminder','user'].includes(entity.attributes?.taskKind)));
 const matchedEventIds=new Set(filteredEvents.map(event=>event.id)),selectedEventAttributes=eventAttributes.filter(attribute=>matchedEventIds.has(attribute.eventId));
 const evidence=[
  ...taskRows.slice(0,boundedLimit).map(task=>({kind:'task',id:task.id,sourceId:'task:'+task.id,taskKind:task.taskKind,taskId:task.taskId,reminderId:task.reminderId,title:task.title,status:task.status,dueAt:task.dueAt,dueDate:task.dueDate,dueTime:task.dueTime,timezone:task.timezone,priority:task.priority,sourceRef:task.sourceId,scheduleState:task.scheduleState,successorReminderId:task.successorReminderId,successorTaskId:task.successorTaskId,successorDueAt:task.successorDueAt,dependencyIds:task.dependencyIds,blockedBy:task.blockedBy})),
  ...visibleEntities.slice(0,boundedLimit).map(entity=>({kind:directIds.has(entity.id)?'entity':'linked_entity',id:entity.id,sourceId:'entity:'+entity.id,label:entity.name,type:entity.type,matched:directIds.has(entity.id),relevance:relevanceByEntity.get(entity.id)||0,graphDepth:depthByEntity.get(entity.id)||0,graphPath:pathByEntity.get(entity.id)||[],linkedBy:relationIdsByEntity.get(entity.id)||[]})),
  ...relationEvidence.slice(0,boundedLimit).map(relation=>({kind:'relation',id:relation.id,sourceId:'relation:'+relation.id,source:relation.sourceName,type:relation.type,target:relation.targetName,at:relation.startedAt||relation.createdAt||null,startedAt:relation.startedAt||null,endedAt:relation.endedAt||null,graphDepth:relation.graphDepth,graphPath:relation.graphPath,certainty:relation.certainty,temporalStatus:relation.temporalStatus,attributes:relation.attributes||{},history:relation.history||{}})),
  ...filteredEvents.map(event=>{const refs=[...eventEntityRefs(event)].filter(id=>expandedIds.has(id));const paths=refs.map(id=>{if(directIds.has(id))return {id,depth:0,path:[]};const queue=[...directIds].sort().map(start=>({id:start,depth:0,path:[]})),seen=new Set(queue.map(row=>row.id));let found=null;for(let q=0;q<queue.length&&!found;q++){const current=queue[q];if(current.depth>=2)continue;for(const relation of graphRelations){if(relation.sourceId!==current.id&&relation.targetId!==current.id)continue;const next=relation.sourceId===current.id?relation.targetId:relation.sourceId;if(seen.has(next))continue;seen.add(next);const candidate={id,depth:current.depth+1,path:[...current.path,relation.id]};if(next===id){found=candidate;break;}queue.push({...candidate,id:next});}}return found||{id,depth:depthByEntity.get(id)||0,path:pathByEntity.get(id)||[]}}).sort((a,b)=>a.depth-b.depth||a.path.join('/').localeCompare(b.path.join('/'))||a.id.localeCompare(b.id));const best=paths[0]||{depth:null,path:[]};return {kind:'event',id:event.id,sourceId:'event:'+event.id,at:event.timestamp,summary:event.payload?.summary||event.payload?.description||event.operations?.find(operation=>operation.operation==='event.note')?.data?.description||event.type,certainty:event.certainty,status:event.status,relevance:eventRelevanceById.get(event.id)||0,linkedEntityIds:refs,linkedEntityNames:refs.map(id=>entityById.get(id)?.name||id),graphDepth:best.depth,graphPath:best.path,provenancePaths:paths}}),
  ...attributeRows.slice(0,boundedLimit).map(attribute=>({kind:'attribute',sourceId:'attribute:'+attribute.entityId+':'+attribute.name,entityId:attribute.entityId,entityName:attribute.entityName,name:attribute.name,value:attribute.value,certainty:attribute.certainty,validAt:attribute.validAt,eventId:attribute.eventId,matched:attribute.matched,graphDepth:attribute.graphDepth,graphPath:attribute.graphPath,linkedBy:attribute.linkedBy})),
  ...temporalAttributeDiagnostics.slice(0,boundedLimit).map(diagnostic=>({...diagnostic})),
  ...historicalAttributeRows.slice(0,boundedLimit).map(attribute=>({kind:'historical_attribute',sourceId:'attribute-history:'+attribute.entityId+':'+attribute.name+':'+(attribute.eventId||attribute.at||'unknown'),entityId:attribute.entityId,entityName:attribute.entityName,name:attribute.name,value:attribute.value,at:attribute.at,validAt:attribute.validAt,certainty:attribute.certainty,eventId:attribute.eventId,correctedByEventId:attribute.correctedByEventId,matched:attribute.matched,graphDepth:attribute.graphDepth,graphPath:attribute.graphPath,linkedBy:attribute.linkedBy})),
  ...selectedEventAttributes.slice(0,boundedLimit).map(attribute=>({kind:'event_attribute',sourceId:'event-attribute:'+attribute.eventId+':'+attribute.name,eventId:attribute.eventId,name:attribute.name,value:attribute.value}))
 ];
 evidence.sort((a,b)=>evidenceRank(b)-evidenceRank(a)||String(a.sourceId||'').localeCompare(String(b.sourceId||'')));
 return {entities:visibleEntities.slice(0,boundedLimit),tasks:taskRows.slice(0,boundedLimit),relations:relationEvidence.slice(0,boundedLimit),events:filteredEvents,attributes:attributeRows.slice(0,boundedLimit),historicalAttributes:historicalAttributeRows.slice(0,boundedLimit),temporalAttributeDiagnostics:temporalAttributeDiagnostics.slice(0,boundedLimit),eventAttributes:selectedEventAttributes.slice(0,boundedLimit),evidence:evidence.slice(0,boundedLimit)};
}
root.CollectorStructuredRecall={searchStructuredMemory,tokenize,normalizeLimit,parseTimeBound,MAX_RESULTS};
})(typeof window!=='undefined'?window:globalThis);