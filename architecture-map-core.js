import {buildModuleGraph} from "./module-dependency-core.js";
export const ARCHITECTURE_MAX_FILES=2000,ARCHITECTURE_MAX_SOURCE_FILES=180;
const LAYERS=[
 {id:"frontend",label:"Frontend / UI",test:p=>/(^|\/)(index|app|main|developer-studio|.*\.html)$/.test(p)||/(ui|frontend|components|pages)\//.test(p)},
 {id:"worker",label:"Worker / API",test:p=>/(worker|api|routes?)/i.test(p)},
 {id:"ai",label:"AI / Cognitive Core",test:p=>/(ai|cognitive|learning|reasoning|memory|engineering-brain|developer-agent)/i.test(p)},
 {id:"database",label:"Database / Migrations",test:p=>/(migrations?\/|\.sql$|database|schema)/i.test(p)},
 {id:"quality",label:"Quality / Security / Tests",test:p=>/(^|\/)(tests?|scripts)\//.test(p)||/(security|review|audit|regression|dependency|patch-validator)/i.test(p)},
 {id:"integrations",label:"Integrations / Plugins",test:p=>/(plugin|skill|marketplace|integration)/i.test(p)},
 {id:"operations",label:"Build / Deploy / Configuration",test:p=>/(^|\/)(\.github|wrangler|package|vite|eslint|tsconfig|README|docs)/i.test(p)}
];
const norm=p=>String(p??"").replace(/\\/g,"/").replace(/^\.\//,"");
export function classifyArchitecturePath(path){const p=norm(path);return LAYERS.find(x=>x.test(p))?.id||"shared";}
export function buildArchitectureMap({repositoryPaths=[],sources=[]}={}){
 const paths=[...new Set(repositoryPaths.map(norm).filter(p=>p&&!p.startsWith("/")&&!p.split("/").includes("..")))].slice(0,ARCHITECTURE_MAX_FILES);
 const sourceList=sources.filter(x=>paths.includes(norm(x?.path))).slice(0,ARCHITECTURE_MAX_SOURCE_FILES).map(x=>({path:norm(x.path),content:String(x.content??"").slice(0,300000)}));
 const graph=buildModuleGraph(sourceList),counts={},members={},crossLayer={};
 for(const layer of [...LAYERS.map(x=>x.id),"shared"]){counts[layer]=0;members[layer]=[];}
 for(const p of paths){const layer=classifyArchitecturePath(p);counts[layer]++;if(members[layer].length<80)members[layer].push(p);}
 const known=new Set(graph.files);
 for(const edge of graph.edges){const from=classifyArchitecturePath(edge.from),to=classifyArchitecturePath(edge.to);if(from===to)continue;const key=from+"->"+to;crossLayer[key]=(crossLayer[key]||0)+1;}
 const expected=[["frontend","index.html","Frontend entry"],["worker","worker-standalone.js","Worker API bundle"],["database","migrations/","Database migrations"],["quality","tests/","Automated tests"],["operations",".github/workflows/","CI workflows"]];
 const missing=expected.filter(([layer,p])=>!paths.some(x=>x===p||x.startsWith(p))).map(x=>({layer:x[0],path:x[1],description:x[2]}));
 const connected=Object.entries(crossLayer).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([connection,edges])=>({connection,edges}));
 const sourceCoverage=paths.length?Number((sourceList.length/paths.filter(p=>/\.(?:js|mjs|cjs)$/.test(p)).length||0).toFixed(2)):0;
 const warnings=[];
 if(!paths.length)warnings.push("ไม่มี repository inventory");
 if(!sourceList.length)warnings.push("ไม่มี source code ที่โหลดได้ จึงแสดงเฉพาะการจัดหมวดหมู่จากชื่อพาธ");
 if(sourceList.length<paths.filter(p=>/\.(?:js|mjs|cjs)$/.test(p)).length)warnings.push("Dependency graph ครอบคลุมเฉพาะ source ที่โหลด ไม่ใช่ทั้ง repository");
 if(graph.unresolved.length)warnings.push("พบ "+graph.unresolved.length+" relative imports ที่ resolve ไม่ได้ใน source subset");
 return {valid:paths.length>0,schemaVersion:1,totalFiles:paths.length,sourceFiles:paths.filter(p=>/\.(?:js|mjs|cjs)$/.test(p)).length,loadedSourceFiles:sourceList.length,sourceCoverage,layers:LAYERS.map(x=>({id:x.id,label:x.label,count:counts[x.id],files:members[x.id]})).concat([{id:"shared",label:"Shared / Other",count:counts.shared,files:members.shared}]),crossLayerConnections:connected,edgeCount:graph.edges.length,unresolvedCount:graph.unresolved.length,missingExpectedComponents:missing,warnings};
}
export function formatArchitectureMap(report){if(!report?.valid)return "ยังไม่มีข้อมูล Repository เพียงพอสำหรับสร้าง Architecture Map";const lines=["UNIVERSE AI · ARCHITECTURE MAP","ไฟล์ทั้งหมด: "+report.totalFiles+" · source code: "+report.sourceFiles+" · โหลดวิเคราะห์: "+report.loadedSourceFiles,"","LAYERS"];for(const x of report.layers)lines.push("- "+x.label+": "+x.count+" files"+(x.files.length?" · "+x.files.slice(0,6).join(", "):""));lines.push("","CROSS-LAYER CONNECTIONS");for(const x of report.crossLayerConnections)lines.push("- "+x.connection+": "+x.edges+" import edges");if(!report.crossLayerConnections.length)lines.push("- ยังไม่มีข้อมูลความสัมพันธ์ข้าม Layer ที่ยืนยันได้");lines.push("","EXPECTED COMPONENTS");for(const x of report.missingExpectedComponents)lines.push("- ตรวจไม่พบ "+x.description+" ("+x.path+")");if(!report.missingExpectedComponents.length)lines.push("- พบองค์ประกอบหลักตามรายการตรวจ");lines.push("","ข้อจำกัด: "+(report.warnings.join(" | ")||"ไม่มีคำเตือนจากข้อมูลที่โหลด"));lines.push("จำนวน edge ที่ตรวจพบ: "+report.edgeCount+" · unresolved: "+report.unresolvedCount);return lines.join("\n");}
