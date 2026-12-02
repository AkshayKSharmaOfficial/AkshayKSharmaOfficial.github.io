import fs from 'node:fs';
import path from 'node:path';
const read=p=>fs.readFileSync(p,'utf8');
const dataPath='assets/quiz-data.js', indexPath='quiz/index.html';
const original=read(dataPath), prefix='window.AKS_QUIZ = ';
const pos=original.indexOf(prefix);
if(pos<0) throw Error('Quiz data format changed');
const data=JSON.parse(original.slice(pos+prefix.length).trim().replace(/;$/,''));
const bank=JSON.parse(read('news-tools/question-bank.json'));
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Unexpected date format');
const slug='daily-'+date;
if(data.quizzes[slug]) {console.log('Already published');process.exit(0);}
const used=new Set(Object.values(data.quizzes).flatMap(q=>q.questions.map(x=>x.q[0].trim().toLowerCase())));
const next=bank.quizzes.find(q=>q.questions.length===20 && q.questions.every(x=>!used.has(x.q[0].trim().toLowerCase())));
if(!next){console.log('No unused quiz available');process.exit(0);}
const pair=x=>Array.isArray(x)&&x.length===2&&x.every(y=>typeof y==='string'&&y.trim());
if(!pair(next.title)||next.pass!==15||new Set(next.questions.map(x=>x.q[0].trim().toLowerCase())).size!==20||!next.questions.every(x=>pair(x.q)&&pair(x.w)&&Array.isArray(x.o)&&x.o.length===4&&x.o.every(pair)&&Number.isInteger(x.a)&&x.a>=0&&x.a<4))throw Error('Invalid bank entry');
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b=x=>'<span data-l="en">'+esc(x[0])+'</span><span data-l="hi" lang="hi" hidden>'+esc(x[1])+'</span>';
const title=[next.title[0]+' - '+date,next.title[1]+' - '+date];
const desc=['Test your practical cyber security knowledge.','अपने व्यावहारिक साइबर सुरक्षा ज्ञान की जाँच करें।'];
let page=read('quiz/ai-based-scams/index.html');
for(const [a,z] of [['ai-based-scams',slug],['AI-Based Scams',esc(title[0])],['AI आधारित ठगी',esc(title[1])],['Understand deepfakes and voice cloning, and how to verify what you see and hear.',esc(desc[0])],['डीपफ़ेक और आवाज़ की नक़ल को समझें, और जो देखें-सुनें उसकी पुष्टि करना सीखें।',esc(desc[1])]])page=page.replaceAll(a,z);
if(!page.includes('data-quiz="'+slug+'"'))throw Error('Template mismatch');
const index=read(indexPath), marker='<div class="grid grid-3 quiz-grid">';
if(index.split(marker).length!==2)throw Error('Listing marker changed');
const card='<a class="card" href="../quiz/'+slug+'/index.html"><span class="quiz-level">'+b(['Daily Quiz','दैनिक क्विज़'])+'</span><h3>'+b(title)+'</h3><p>'+b(desc)+'</p><p class="quiz-meta">'+b(['20 questions · pass 15/20','20 प्रश्न · पास होने के लिए 15/20'])+'</p><span class="card-foot">'+b(['Start quiz','क्विज़ शुरू करें'])+'</span></a>';
data.quizzes[slug]={...next,title};
if(process.argv.includes('--dry-run')){console.log('Validated '+slug);process.exit(0);}
fs.mkdirSync(path.join('quiz',slug),{recursive:true});
fs.writeFileSync(path.join('quiz',slug,'index.html'),page);
fs.writeFileSync(dataPath,original.slice(0,pos)+prefix+JSON.stringify(data)+';\n');
fs.writeFileSync(indexPath,index.replace(marker,marker+'\n'+card));
console.log('Generated '+slug);
