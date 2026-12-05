import fs from 'node:fs';
import path from 'node:path';
const read=p=>fs.readFileSync(p,'utf8');
const dataPath='assets/quiz-data.js', indexPath='quiz/index.html';
const original=read(dataPath), prefix='window.AKS_QUIZ = ';
const pos=original.indexOf(prefix);
if(pos<0) throw Error('Quiz data format changed');
const data=JSON.parse(original.slice(pos+prefix.length).trim().replace(/;$/,''));
const bank=JSON.parse(read('news-tools/question-bank.json'));
const templatePath='quiz/ai-based-scams/index.html';
const template=read(templatePath);
const runnerTags=html=>Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']*\/assets\/quiz\.js(?:\?[^"']*)?)["']/gi),match=>match[1]);
const sharedRunner=runnerTags(template)[0];
if(!/^\.\.\/\.\.\/assets\/quiz\.js\?v=[\w.-]+$/.test(sharedRunner??''))
  throw Error('Quiz template must use the versioned shared certificate runner');
function checkQuizPage(id, html) {
  const scripts=runnerTags(html);
  const dataScript='../../assets/quiz-data.js?v='+id+'-2';
  const order=['assets/signatures.js','assets/vendor/qrcode-generator.js','assets/certificate-renderer.js','assets/quiz.js'].map(source=>html.indexOf(source));
  if(order.some((position,index)=>position<0||(index>0&&position<=order[index-1])))
    throw Error('Quiz page is missing the shared certificate renderer or dependencies: '+id);
  if(!html.includes('data-quiz="'+id+'"')||scripts.length!==1||scripts[0]!==sharedRunner||
    !html.includes('src="'+dataScript+'"'))
    throw Error('Quiz page does not use the shared certificate flow: '+id);
}
for(const id of Object.keys(data.quizzes)) checkQuizPage(id,read(path.join('quiz',id,'index.html')));
if(process.argv.includes('--audit-certificate-pages')){
  console.log('Audited '+Object.keys(data.quizzes).length+' published certificate entry points');
  process.exit(0);
}
const normalized=text=>text.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const pair=value=>Array.isArray(value)&&value.length===2&&value.every(text=>typeof text==='string'&&text.trim());
const published=[new Set(),new Set()];
const seen=[new Set(),new Set()];
for(const [id,quiz] of Object.entries(data.quizzes)){
  const questions=id.startsWith('daily-')?published:seen;
  for(const {q} of quiz.questions) q.forEach((text,language)=>questions[language].add(normalized(text)));
}
if(!Array.isArray(bank.quizzes)||!bank.quizzes.length) throw Error('Empty daily quiz bank');
for(const [index,quiz] of bank.quizzes.entries()){
  if(!pair(quiz.title)||quiz.pass!==15||!Array.isArray(quiz.questions)||quiz.questions.length!==20)
    throw Error('Invalid daily quiz '+(index+1));
  for(const question of quiz.questions){
    const {q,o,a,w}=question;
    if(!pair(q)||!pair(w)||!Array.isArray(o)||o.length!==4||!o.every(pair)||
      !Number.isInteger(a)||a<0||a>=4||
      [0,1].some(language=>new Set(o.map(option=>normalized(option[language]))).size!==4))
      throw Error('Invalid question in daily quiz '+(index+1));
    q.forEach((text,language)=>{
      const value=normalized(text);
      if(seen[language].has(value)) throw Error('Duplicate question in daily quiz '+(index+1)+': '+text);
      seen[language].add(value);
    });
  }
}
if(process.argv.includes('--validate-bank')){
  console.log('Validated '+bank.quizzes.length+' daily quizzes');
  process.exit(0);
}
const pilotStart=Date.parse('2026-12-03T00:00:00Z');
const dayMs=86_400_000;
const override=process.argv.find(arg=>arg.startsWith('--date='))?.slice(7);
const date=override??new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const utcDate=new Date(date+'T00:00:00Z');
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+utcDate)||utcDate.toISOString().slice(0,10)!==date)
  throw Error('Invalid publication date');
const targetIndex=(+utcDate-pilotStart)/dayMs;
const catchUp=process.argv.includes('--catch-up');
const dryRun=process.argv.includes('--dry-run');
const first=catchUp?0:targetIndex;
const last=Math.min(targetIndex,bank.quizzes.length-1);
let index=read(indexPath);
for(let slot=Math.max(first,0);slot<=last;slot++){
  const day=new Date(pilotStart+slot*dayMs).toISOString().slice(0,10);
  publish(day,bank.quizzes[slot]);
}
if(last<Math.max(first,0)) console.log('No pilot quiz due for '+date);


if(!dryRun){
  const homepage=read('index.html');
  const listed=new Set(Array.from(index.matchAll(/href="\.\.\/quiz\/([a-z0-9-]+)\/index\.html"/g), match=>match[1]));
  const quizzes=Object.entries(data.quizzes).filter(([id])=>
    listed.has(id)&&(!id.startsWith('daily-')||id.slice(6)<=date));
  const questions=quizzes.reduce((sum,[,quiz])=>sum+quiz.questions.length,0);
  const updated=homepage.replace(/data-count="\d+">\d+(?=<\/span><\/span><span class="impact-label"><span data-l="en">(Quizzes with certificates|Quiz questions)<\/span>)/g,
    (_,label)=>{
      const count=label==='Quizzes with certificates'?quizzes.length:questions;
      return 'data-count="'+count+'">'+count;
    });
  if(updated!==homepage) fs.writeFileSync('index.html',updated);
}

function publish(date,next){
  const slug='daily-'+date;
  const file=path.join('quiz',slug,'index.html');
  const link='href="../quiz/'+slug+'/index.html"';
  const cardCount=index.split(link).length-1;
  if(data.quizzes[slug]){
    if(JSON.stringify(data.quizzes[slug].questions)!==JSON.stringify(next.questions)||cardCount!==1)
      throw Error('Existing publication conflicts with the pilot schedule: '+slug);
    console.log('Already published '+slug);
    return;
  }
  if(fs.existsSync(file)||cardCount!==0)
    throw Error('Partial publication requires review: '+slug);
  if(next.questions.some(({q})=>q.some((title,language)=>published[language].has(normalized(title)))))
    throw Error('Scheduled questions are already assigned to another date: '+slug);
  const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const b=x=>'<span data-l="en">'+esc(x[0])+'</span><span data-l="hi" lang="hi" hidden>'+esc(x[1])+'</span>';
  const title=next.title;
  const desc=['Test your practical cyber security knowledge.','अपने व्यावहारिक साइबर सुरक्षा ज्ञान की जाँच करें।'];
  let page=template;
  for(const [a,z] of [['ai-based-scams',slug],['AI-Based Scams',esc(title[0])],['AI आधारित ठगी',esc(title[1])],['Understand deepfakes and voice cloning, and how to verify what you see and hear.',esc(desc[0])],['डीपफ़ेक और आवाज़ की नक़ल को समझें, और जो देखें-सुनें उसकी पुष्टि करना सीखें।',esc(desc[1])]])page=page.replaceAll(a,z);
  checkQuizPage(slug,page);
  const marker='<div class="grid grid-3 quiz-grid">';
  if(index.split(marker).length!==2)throw Error('Listing marker changed');
  const card='<a class="card" href="../quiz/'+slug+'/index.html"><span class="quiz-level">'+b(['Daily Quiz','दैनिक क्विज़'])+'</span><h3>'+b(title)+'</h3><p>'+b(desc)+'</p><p class="quiz-meta">'+b(['20 questions · pass 15/20','20 प्रश्न · पास होने के लिए 15/20'])+'</p><span class="card-foot">'+b(['Start quiz','क्विज़ शुरू करें'])+'</span></a>';
  data.quizzes[slug]={...next,title};
  for(const {q} of next.questions) q.forEach((text,language)=>published[language].add(normalized(text)));
  index=index.replace(marker,marker+'\n'+card);
  if(dryRun){console.log('Validated '+slug);return;}
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,page,{flag:'wx'});
  fs.writeFileSync(dataPath,original.slice(0,pos)+prefix+JSON.stringify(data)+';\n');
  fs.writeFileSync(indexPath,index);
  console.log('Generated '+slug);
}
