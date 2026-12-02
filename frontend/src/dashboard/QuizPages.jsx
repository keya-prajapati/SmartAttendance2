import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, ClipboardList, Eye, Plus, Save, Send, Sparkles, Timer, X } from "lucide-react";
import { api, Panel, RefreshButton, useNotify } from "./DashboardShared";
import { Err, Sel, useApi } from "./SchoolPages";

const stamp = (s) => s ? new Date(s).toLocaleString() : "--";
const nowMs = () => Date.now();
const localDate = (s) => { if (!s) return ""; const d = new Date(s); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16); };
const freshQ = (type="MCQ") => ({ type, question:"", optionA:"", optionB:"", optionC:"", optionD:"", correctAnswer:type==="MCQ"?"A":"T", marks:"1" });
const formFrom = (q, classes) => ({ title:q?.Title||"", description:q?.Description||"", classId:String(q?.ClassID||""), standard:String(classes.find(c=>String(c.ClassID)===String(q?.ClassID))?.ClassNumber||""), sectionId:String(q?.SectionID||""), subjectId:String(q?.SubjectID||""), startsAt:localDate(q?.StartsAt), endsAt:localDate(q?.EndsAt), timeLimitMinutes:String(q?.TimeLimitMinutes||20), revealResults:Boolean(q?.RevealResults), questions:q?.questions?.map(x=>({ type:x.QuestionType, question:x.QuestionText, optionA:x.OptionA||"", optionB:x.OptionB||"", optionC:x.OptionC||"", optionD:x.OptionD||"", correctAnswer:x.CorrectAnswer, marks:String(x.Marks) }))||[freshQ()] });
const total = (qs) => qs.reduce((n,q)=>n+(Number(q.marks)||0),0);

function QuizEditor({ initial, assignments, classes, onClose, onSaved }) {
  const [f,setF]=useState(()=>formFrom(initial,classes)); const [busy,setBusy]=useState(false); const [error,setError]=useState("");const [validationErrors,setValidationErrors]=useState([]);
  const groups=useMemo(()=>{const m=new Map();for(const a of assignments){const k=String(a.ClassID);if(!m.has(k))m.set(k,{name:a.ClassName,sections:new Map()});const c=m.get(k);if(!c.sections.has(String(a.SectionID)))c.sections.set(String(a.SectionID),{name:a.SectionName,subjects:[]});c.sections.get(String(a.SectionID)).subjects.push({id:a.SubjectID,name:a.SubjectName});}return m;},[assignments]);
  const selectedStandard=f.standard||String(classes.find(c=>String(c.ClassID)===String(f.classId))?.ClassNumber||"");
  const classOpts=Array.from({length:12},(_,i)=>{const standard=i+1;const row=classes.find(c=>Number(c.ClassNumber)===standard);return {value:String(standard),label:`Standard ${standard}${row?"":" (not configured)"}`};}); const sectionOpts=[...(groups.get(f.classId)?.sections||[])].map(([value,s])=>({value,label:s.name})); const subjectOpts=[...new Map((groups.get(f.classId)?.sections.get(f.sectionId)?.subjects||[]).map(s=>[String(s.id),{value:s.id,label:s.name}])).values()];
  const update=(key,value)=>{setValidationErrors([]);setError("");setF(x=>({...x,[key]:value}));}; const setQuestion=(i,key,value)=>{setValidationErrors([]);setError("");setF(x=>({...x,questions:x.questions.map((q,j)=>j===i?{...q,[key]:value}:q)}));};
  const isExisting=Boolean(initial?.QuizID);
  const save=async(publish=false)=>{setBusy(true);setError("");setValidationErrors([]);try{let result;if(isExisting){await api(`/quizzes/teacher/${initial.QuizID}`,{method:"PUT",body:f});result={quizId:initial.QuizID};}else result=await api("/quizzes/teacher",{method:"POST",body:f});if(publish)await api(`/quizzes/teacher/${result.quizId}/publish`,{method:"POST"});await onSaved(publish?"Quiz published.":"Draft saved.");}catch(e){setError(e.message);setValidationErrors(e.errors||[]);}finally{setBusy(false);}};
  return <div className="quiz-overlay" role="dialog" aria-modal="true" aria-label={isExisting?"Edit draft quiz":"Create quiz"}><div className="quiz-editor">
    <div className="quiz-editor-head"><div><h2>{isExisting?"Edit draft":"Create quiz"}</h2><p>Questions: {f.questions.length} · Total marks: {total(f.questions)}</p></div><button className="dash-icon-btn" onClick={onClose} aria-label="Close"><X size={19}/></button></div>
    <div className="quiz-editor-body"><div className="dash-form">
      <label className="dash-field"><span>Quiz title</span><input maxLength="160" value={f.title} onChange={e=>update("title",e.target.value)}/></label>
      <label className="dash-field"><span>Description (optional)</span><textarea maxLength="1000" rows="2" value={f.description} onChange={e=>update("description",e.target.value)}/></label>
      <div className="dash-form-grid"><Sel label="Standard" value={selectedStandard} onChange={v=>{const row=classes.find(c=>Number(c.ClassNumber)===Number(v));setF(x=>({...x,standard:v,classId:row?String(row.ClassID):"",sectionId:"",subjectId:""}));}} options={classOpts} all="Select standard" required/><Sel label="Section" value={f.sectionId} onChange={v=>setF(x=>({...x,sectionId:v,subjectId:""}))} options={sectionOpts} all="Your assigned sections" required/><Sel label="Subject" value={f.subjectId} onChange={v=>update("subjectId",v)} options={subjectOpts} all="Subjects from your assignment" required/></div>
      {!groups.get(f.classId)?.sections.size&&selectedStandard&&<p className="dash-muted">No teacher assignment is configured for Standard {selectedStandard}. You can select every standard, but saving a quiz requires an assigned section and subject.</p>}
      <div className="dash-form-grid"><label className="dash-field"><span>Start date and time</span><input type="datetime-local" value={f.startsAt} onChange={e=>update("startsAt",e.target.value)} required/></label><label className="dash-field"><span>End date and time</span><input type="datetime-local" value={f.endsAt} min={f.startsAt||undefined} onChange={e=>update("endsAt",e.target.value)} required/></label><label className="dash-field"><span>Time limit (minutes)</span><input type="number" min="1" max="600" value={f.timeLimitMinutes} onChange={e=>update("timeLimitMinutes",e.target.value)}/></label></div>
      <label className="quiz-reveal"><input type="checkbox" checked={f.revealResults} onChange={e=>update("revealResults",e.target.checked)}/> Reveal results immediately after submission</label>
      <div className="quiz-question-list">{f.questions.map((q,i)=><section className="quiz-question-edit" key={i}><div className="quiz-question-toolbar"><strong>Question {i+1}</strong><div className="quiz-actions"><button type="button" className="dash-ghost-btn" title="Move up" disabled={!i} onClick={()=>setF(x=>{const a=[...x.questions];[a[i-1],a[i]]=[a[i],a[i-1]];return {...x,questions:a};})}><ArrowUp size={15}/></button><button type="button" className="dash-ghost-btn" title="Move down" disabled={i===f.questions.length-1} onClick={()=>setF(x=>{const a=[...x.questions];[a[i+1],a[i]]=[a[i],a[i+1]];return {...x,questions:a};})}><ArrowDown size={15}/></button><button type="button" className="dash-ghost-btn" disabled={f.questions.length===1} onClick={()=>setF(x=>({...x,questions:x.questions.filter((_,j)=>j!==i)}))}><X size={15}/> Remove</button></div></div>
        <div className="dash-form-grid"><Sel label="Type" value={q.type} onChange={v=>setQuestion(i,"type",v)} options={[{value:"MCQ",label:"Multiple choice"},{value:"TrueFalse",label:"True / False"}]}/><label className="dash-field"><span>Marks</span><input type="number" min="0.01" step="0.01" value={q.marks} onChange={e=>setQuestion(i,"marks",e.target.value)}/></label></div>
        <label className="dash-field"><span>Question</span><textarea rows="2" maxLength="2000" value={q.question} onChange={e=>setQuestion(i,"question",e.target.value)}/></label>
        {q.type==="MCQ"?<><div className="quiz-options-edit">{["A","B","C","D"].map(letter=><label className="dash-field" key={letter}><span>Option {letter}</span><input maxLength="500" value={q[`option${letter}`]} onChange={e=>setQuestion(i,`option${letter}`,e.target.value)}/></label>)}</div><Sel label="Correct option" value={q.correctAnswer} onChange={v=>setQuestion(i,"correctAnswer",v)} options={["A","B","C","D"].map(x=>({value:x,label:`Option ${x}`}))}/></>:<Sel label="Correct answer" value={q.correctAnswer} onChange={v=>setQuestion(i,"correctAnswer",v)} options={[{value:"T",label:"True"},{value:"F",label:"False"}]}/>}
      </section>)}<button type="button" className="dash-ghost-btn" onClick={()=>update("questions",[...f.questions,freshQ()])}><Plus size={16}/> Add question</button></div>
      {error&&<Err msg={error}/>}{validationErrors.length>0&&<div className="dash-error" role="alert"><div><strong>Correct these quiz fields:</strong><ul>{validationErrors.map((item,index)=><li key={String(item.field)+index}><strong>{String(item.field).startsWith("questions.")?"Question "+(Number(String(item.field).split(".")[1])+1)+" - "+String(item.field).split(".").slice(2).join(" "):item.field}:</strong> {item.message}</li>)}</ul></div></div>}<div className="dash-form-actions"><button className="dash-ghost-btn" onClick={onClose}>Cancel</button><button className="dash-ghost-btn" disabled={busy} onClick={()=>save(false)}><Save size={16}/>{busy?"Saving…":"Save draft"}</button><button className="dash-primary-btn" disabled={busy} onClick={()=>save(true)}><Send size={16}/>{busy?"Saving…":"Publish quiz"}</button></div>
    </div></div></div></div>;
}

function QuizAIGenerator({ assignments, classes, loadingAssignments, onClose, onGenerated }) {
  const [config, setConfig] = useState(null);
  const [configError, setConfigError] = useState("");
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ classId:"", sectionId:"", subjectId:"", board:"GSEB", medium:"English", topic:"", questionCount:"10", difficulty:"auto", questionType:"auto", sourceText:"" });
  const grouped = useMemo(() => {
    const map = new Map();
    for (const assignment of assignments) {
      const classId = String(assignment.ClassID);
      if (!map.has(classId)) map.set(classId, { classNumber:assignment.ClassNumber, className:assignment.ClassName, sections:new Map() });
      const cls = map.get(classId);
      if (!cls.sections.has(String(assignment.SectionID))) cls.sections.set(String(assignment.SectionID), { name:assignment.SectionName, subjects:[] });
      const section = cls.sections.get(String(assignment.SectionID));
      if (!section.subjects.some((subject) => String(subject.id) === String(assignment.SubjectID))) {
        section.subjects.push({ id:assignment.SubjectID, name:assignment.SubjectName });
      }
    }
    return map;
  }, [assignments]);
  const classRows = classes.filter((cls) => grouped.has(String(cls.ClassID)));
  const sectionRows = [...(grouped.get(form.classId)?.sections || [])];
  const subjectRows = grouped.get(form.classId)?.sections.get(form.sectionId)?.subjects || [];
  const update = (key, value) => {
    setError("");
    setForm((current) => ({ ...current, [key]:value }));
  };

  useEffect(() => {
    let active = true;
    api("/quizzes/teacher/ai-config").then((value) => {
      if (active) setConfig(value);
    }).catch((e) => {
      if (active) setConfigError(e.message || "Could not check AI quiz configuration.");
    }).finally(() => {
      if (active) setLoadingConfig(false);
    });
    return () => { active = false; };
  }, []);

  const generate = async (event) => {
    event.preventDefault();
    setError("");
    const selectedClass = classRows.find((row) => String(row.ClassID) === form.classId);
    if (!selectedClass || !form.sectionId || !form.subjectId) {
      setError("Select an assigned class, section, and subject.");
      return;
    }
    setGenerating(true);
    try {
      const result = await api("/quizzes/teacher/generate", {
        method:"POST",
        body:{
          classId:Number(form.classId),
          sectionId:Number(form.sectionId),
          subjectId:Number(form.subjectId),
          standard:Number(selectedClass.ClassNumber),
          board:form.board,
          medium:form.medium,
          topic:form.topic.trim(),
          questionCount:Number(form.questionCount),
          difficulty:form.difficulty,
          questionType:form.questionType,
          sourceText:form.sourceText.trim(),
        },
      });
      if (!result || !Array.isArray(result.questions) || !result.questions.length) {
        throw new Error("The AI service returned no quiz questions. No questions were added.");
      }
      onGenerated({
        new:true,
        Title:result.title,
        Description:[result.description, result.sourceLabel].filter(Boolean).join(" · "),
        ClassID:Number(form.classId),
        SectionID:Number(form.sectionId),
        SubjectID:Number(form.subjectId),
        TimeLimitMinutes:20,
        questions:result.questions.map((question) => ({
          QuestionType:question.type,
          QuestionText:question.question,
          OptionA:question.optionA || "",
          OptionB:question.optionB || "",
          OptionC:question.optionC || "",
          OptionD:question.optionD || "",
          CorrectAnswer:question.correctAnswer,
          Marks:question.marks,
        })),
      });
    } catch (e) {
      setError(e.message || "Quiz generation failed.");
    } finally {
      setGenerating(false);
    }
  };

  return <div className="quiz-overlay" role="dialog" aria-modal="true" aria-label="Generate quiz with AI"><div className="quiz-modal">
    <div className="quiz-editor-head"><div><h2><Sparkles size={20}/> Generate Quiz with AI</h2><p>Generated questions are loaded into the manual quiz editor for review before saving.</p></div><button className="dash-icon-btn" onClick={onClose} aria-label="Close"><X size={19}/></button></div>
    <div className="quiz-editor-body">
      {loadingConfig?<div className="dash-empty">Checking AI quiz configuration…</div>:configError?<div className="dash-error" role="alert">{configError}</div>:!config?.configured?<div className="dash-error" role="alert">{config?.setupMessage || "AI quiz generation is unavailable. Check the backend AI settings and try again."}</div>:null}
      {config?.ocrSetupMessage&&<p className="dash-muted">{config.ocrSetupMessage} You can still provide source text below.</p>}
      {config?.supportedLanguages?.length>0&&!config.supportedLanguages.includes(form.medium)&&<p className="dash-muted" role="status">The backend provider has not declared support for {form.medium}; generation may return a configuration error.</p>}
      {loadingAssignments?<div className="dash-empty">Loading your teaching assignments…</div>:classRows.length===0&&<div className="dash-error" role="alert">No assigned class, section, and subject are available. Ask an administrator to configure your teaching assignment.</div>}
      <form className="dash-form" onSubmit={generate}>
        <div className="dash-form-grid">
          <label className="dash-field"><span>Assigned class / standard</span><select required value={form.classId} onChange={(e)=>setForm((current)=>({...current,classId:e.target.value,sectionId:"",subjectId:""}))}><option value="">Select class</option>{classRows.map((cls)=><option key={cls.ClassID} value={cls.ClassID}>Standard {cls.ClassNumber} · {cls.ClassName}</option>)}</select></label>
          <label className="dash-field"><span>Section</span><select required value={form.sectionId} onChange={(e)=>setForm((current)=>({...current,sectionId:e.target.value,subjectId:""}))}><option value="">Select assigned section</option>{sectionRows.map(([id,section])=><option key={id} value={id}>{section.name}</option>)}</select></label>
          <label className="dash-field"><span>Subject</span><select required value={form.subjectId} onChange={(e)=>update("subjectId",e.target.value)}><option value="">Select assigned subject</option>{subjectRows.map((subject)=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
          <label className="dash-field"><span>Board context</span><select value={form.board} onChange={(e)=>update("board",e.target.value)}><option value="GSEB">GSEB</option><option value="CBSE">CBSE</option><option value="Other">Other</option></select></label>
          <label className="dash-field"><span>Teaching medium</span><select value={form.medium} onChange={(e)=>update("medium",e.target.value)}>{["English","Gujarati","Hindi"].map((medium)=><option key={medium}>{medium}</option>)}</select></label>
          <label className="dash-field"><span>Topic or chapter</span><input required maxLength="160" value={form.topic} onChange={(e)=>update("topic",e.target.value)} placeholder="e.g. Fractions"/></label>
          <label className="dash-field"><span>Number of questions</span><input required type="number" min="1" max="25" value={form.questionCount} onChange={(e)=>update("questionCount",e.target.value)}/></label>
          <label className="dash-field"><span>Difficulty</span><select value={form.difficulty} onChange={(e)=>update("difficulty",e.target.value)}><option value="auto">Auto for standard</option><option value="easy">Easy</option><option value="moderate">Moderate</option><option value="challenging">Challenging</option></select></label>
          <label className="dash-field"><span>Question type</span><select value={form.questionType} onChange={(e)=>update("questionType",e.target.value)}><option value="auto">Mixed / automatic</option><option value="MCQ">Multiple choice</option><option value="TrueFalse">True / False</option></select></label>
        </div>
        <label className="dash-field"><span>Optional source material</span><textarea rows="4" maxLength="16000" value={form.sourceText} onChange={(e)=>update("sourceText",e.target.value)} placeholder="Paste teacher-reviewed notes or textbook excerpt to ground the questions."/></label>
        <p className="dash-muted">{form.sourceText.length}/16000 characters. Without source material, generated questions are general practice and are not verified against a board syllabus.</p>
        {error&&<Err msg={error}/>}
        <div className="dash-form-actions"><button type="button" className="dash-ghost-btn" disabled={generating} onClick={onClose}>Cancel</button><button type="submit" className="dash-primary-btn" disabled={generating||loadingConfig||loadingAssignments||Boolean(configError)||!config?.configured||!classRows.length}><Sparkles size={16}/>{generating?"Generating…":"Generate questions"}</button></div>
      </form>
    </div>
  </div></div>;
}

export function TeacherQuizzesPage(){
  const notify=useNotify(), list=useApi("/quizzes/teacher"), assignment=useApi("/teacher/my-classes"), classCatalog=useApi("/classes");
  const [editor,setEditor]=useState(null),[aiGenerator,setAiGenerator]=useState(false),[results,setResults]=useState(null),[detail,setDetail]=useState(null);
  const act=async(fn)=>{try{await fn();notify("Quiz updated.");list.reload();}catch(e){notify(e.message,"error");}};
  return <>
    <Panel title="Quizzes" sub="Create quizzes for your assigned classes and subjects" right={<div className="quiz-actions"><RefreshButton onClick={list.reload} busy={list.loading}/><button className="dash-ghost-btn" onClick={()=>setAiGenerator(true)}><Sparkles size={16}/> Generate Quiz with AI</button><button className="dash-primary-btn" onClick={()=>setEditor({new:true})}><Plus size={16}/> Create quiz</button></div>}>
      {list.loading?<div className="dash-empty">Loading quizzes…</div>:list.error?<div className="dash-empty">{list.error}</div>:!list.data?.length?<div className="dash-empty">No quizzes yet. Create a draft quiz to get started.</div>:<div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Quiz</th><th>Class / Section</th><th>Subject</th><th>Schedule</th><th>Questions</th><th>Status</th><th>Actions</th></tr></thead><tbody>{list.data.map(q=><tr key={q.QuizID}><td className="strong">{q.Title}</td><td>{q.ClassName} / {q.SectionName}</td><td>{q.SubjectName}</td><td>{stamp(q.StartsAt)}</td><td>{q.QuestionCount} · {q.TotalMarks||0} marks</td><td><span className={`dash-pill ${q.Status==="Published"?"present":""}`}>{q.Status}</span></td><td><div className="quiz-actions">{q.Status==="Draft"&&<button className="dash-ghost-btn" onClick={async()=>{try{setEditor(await api(`/quizzes/teacher/${q.QuizID}`));}catch(e){notify(e.message,"error");}}}>Edit</button>}{q.Status==="Draft"&&<button className="dash-ghost-btn" onClick={()=>act(async()=>api(`/quizzes/teacher/${q.QuizID}/publish`,{method:"POST"}))}>Publish</button>}{q.Status==="Published"&&<button className="dash-ghost-btn" onClick={async()=>{try{setResults({quiz:q,rows:await api(`/quizzes/teacher/${q.QuizID}/results`)});}catch(e){notify(e.message,"error");}}}>Results</button>}</div></td></tr>)}</tbody></table></div>}
    </Panel>
    {aiGenerator&&<QuizAIGenerator assignments={assignment.data||[]} classes={classCatalog.data||[]} loadingAssignments={assignment.loading||classCatalog.loading} onClose={()=>setAiGenerator(false)} onGenerated={(generated)=>{setAiGenerator(false);setEditor(generated);}}/>}
    {editor&&<QuizEditor initial={editor.new&&!editor.Title?null:editor} assignments={assignment.data||[]} classes={classCatalog.data||[]} onClose={()=>setEditor(null)} onSaved={async message=>{setEditor(null);notify(message);await list.reload();}}/>}
    {results&&<div className="quiz-overlay"><div className="quiz-modal"><div className="quiz-editor-head"><div><h2>{results.quiz.Title} results</h2><p>All active students in this quiz’s class and section</p></div><div className="quiz-actions">{!results.quiz.RevealResults&&!results.quiz.ResultsReleased&&<button className="dash-primary-btn" onClick={async()=>{try{await api(`/quizzes/teacher/${results.quiz.QuizID}/release-results`,{method:"POST"});setResults(x=>({...x,quiz:{...x.quiz,ResultsReleased:1}}));notify("Quiz results released to students.");}catch(e){notify(e.message,"error");}}}>Release results</button>}<button className="dash-icon-btn" onClick={()=>{setResults(null);setDetail(null)}}><X size={19}/></button></div></div>{detail?<AttemptDetail value={detail} onBack={()=>setDetail(null)}/>:<div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Student</th><th>Roll no.</th><th>Marks</th><th>Percent</th><th>Submitted</th><th>Status</th></tr></thead><tbody>{results.rows.map(a=><tr key={a.StudentID}><td>{a.AttemptID?<button className="dash-link-btn" onClick={async()=>{try{setDetail(await api(`/quizzes/teacher/${results.quiz.QuizID}/results/${a.AttemptID}`));}catch(e){notify(e.message,"error");}}}>{a.StudentName}</button>:a.StudentName}</td><td>{a.RollNumber}</td><td>{a.ObtainedMarks??"--"} / {a.TotalMarks??results.quiz.TotalMarks}</td><td>{a.Percentage==null?"--":`${a.Percentage}%`}</td><td>{stamp(a.SubmittedAt)}</td><td><span className={`dash-pill ${a.QuizStatus==="COMPLETED"?"present":a.QuizStatus==="OVERDUE"?"absent":""}`}>{a.QuizStatus}</span></td></tr>)}</tbody></table></div>}</div></div>}
  </>;
}

function AttemptDetail({value,onBack}){return <div className="quiz-detail"><button className="dash-ghost-btn" onClick={onBack}>Back to results</button><h3>{value.StudentName} · {value.RollNumber}</h3><p>{value.ObtainedMarks} / {value.TotalMarks} · {value.Status} · {stamp(value.SubmittedAt)}</p>{value.answers.map(q=><section className="quiz-answer-card" key={q.Position}><strong>{q.Position}. {q.QuestionText}</strong><p>Student answer: {answerLabel(q,q.SelectedAnswer)||"No answer"}</p><p>Correct answer: {answerLabel(q,q.CorrectAnswer)}</p><p>{q.MarksAwarded||0} / {q.Marks} marks</p></section>)}</div>;}
const answerLabel=(q,a)=>q.QuestionType==="MCQ"?({A:q.OptionA,B:q.OptionB,C:q.OptionC,D:q.OptionD}[a]):a==="T"?"True":a==="F"?"False":"";

export function StudentQuizzesPage(){const notify=useNotify();const quizzes=useApi("/quizzes/student");const reloadQuizzes=quizzes.reload;const [attempt,setAttempt]=useState(null);const [result,setResult]=useState(null);const [busy,setBusy]=useState(false);const [answers,setAnswers]=useState({});const [seconds,setSeconds]=useState(0);
 const start=async q=>{setBusy(true);try{const a=await api(`/quizzes/student/${q.QuizID}/start`,{method:"POST"});setAttempt({...a,QuizID:q.QuizID});setAnswers(Object.fromEntries((a.answers||[]).map(x=>[x.QuestionID,x.SelectedAnswer||""])));setSeconds(Math.max(0,Math.ceil((new Date(a.deadlineAt)-nowMs())/1000)));}catch(e){notify(e.message,"error");quizzes.reload();}finally{setBusy(false);}};
 const submit=useCallback(async()=>{if(!attempt||busy)return;setBusy(true);try{const r=await api(`/quizzes/student/attempts/${attempt.attemptId}/submit`,{method:"POST",body:{answers:attempt.questions.map(q=>({questionId:q.QuestionID,answer:answers[q.QuestionID]||null}))}});setAttempt(null);setResult(r);await reloadQuizzes();}catch(e){notify(e.message,"error");if(e.status===409){try{const r=await api(`/quizzes/student/attempts/${attempt.attemptId}`);if(r.Status!=="InProgress"){setAttempt(null);setResult({revealed:r.revealed,obtainedMarks:r.ObtainedMarks,totalMarks:r.TotalMarks,percentage:r.TotalMarks?Number(r.ObtainedMarks)/Number(r.TotalMarks)*100:null});}}catch{setAttempt(null);}}}finally{setBusy(false);}},[attempt,answers,busy,notify,reloadQuizzes]);
 useEffect(()=>{if(!attempt)return;const t=setInterval(()=>setSeconds(Math.max(0,Math.ceil((new Date(attempt.deadlineAt)-Date.now())/1000))),500);return()=>clearInterval(t);},[attempt]);
 useEffect(()=>{if(attempt&&seconds===0){const t=setTimeout(()=>submit(),0);return()=>clearTimeout(t);}},[attempt,seconds,submit]);
 useEffect(()=>{if(!attempt)return;const t=setTimeout(()=>api(`/quizzes/student/attempts/${attempt.attemptId}/answers`,{method:"PUT",body:{answers:attempt.questions.map(q=>({questionId:q.QuestionID,answer:answers[q.QuestionID]||null}))}}).catch(e=>{if(e.status===409)notify("Time has expired. Submitting your saved answers.","info");}),450);return()=>clearTimeout(t);},[answers,attempt,notify]);
 if(result)return <Panel title="Quiz submitted"><div className="quiz-result"><CheckCircle2 size={32}/>{result.revealed?<><h2>{result.obtainedMarks} / {result.totalMarks}</h2><p>{result.percentage}%</p></>:<p>Quiz submitted. Result will be available after the teacher releases it.</p>}<button className="dash-primary-btn" onClick={()=>{setResult(null);quizzes.reload();}}>Back to quizzes</button></div></Panel>;
 if(attempt)return <Panel title={attempt.quiz.Title} sub={attempt.quiz.Description||"Read each question carefully. Your answers save automatically."} right={<div className={`quiz-clock ${seconds<60?"urgent":""}`}><Timer size={17}/> {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</div>}><div className="quiz-taking">{attempt.questions.map((q,i)=><section className="quiz-take-card" key={q.QuestionID}><div className="quiz-question-toolbar"><strong>Question {i+1}</strong><span>{q.Marks} marks</span></div><h3>{q.QuestionText}</h3>{q.QuestionType==="MCQ"?["A","B","C","D"].map(k=><label className={`quiz-choice ${answers[q.QuestionID]===k?"selected":""}`} key={k}><input type="radio" name={`q${q.QuestionID}`} checked={answers[q.QuestionID]===k} onChange={()=>setAnswers(x=>({...x,[q.QuestionID]:k}))}/><span className="quiz-choice-letter">{k}</span>{q[`Option${k}`]}</label>):[ ["T","True"],["F","False"] ].map(([k,label])=><label className={`quiz-choice ${answers[q.QuestionID]===k?"selected":""}`} key={k}><input type="radio" name={`q${q.QuestionID}`} checked={answers[q.QuestionID]===k} onChange={()=>setAnswers(x=>({...x,[q.QuestionID]:k}))}/>{label}</label>)}</section>)}<div className="quiz-submit-row"><span>Your progress saves as you answer.</span><button className="dash-primary-btn" disabled={busy} onClick={submit}>{busy?"Submitting…":"Submit quiz"}</button></div></div></Panel>;
 const rows=quizzes.data||[];return <Panel title="Quizzes" sub="Upcoming, available and completed quizzes" right={<RefreshButton onClick={quizzes.reload} busy={quizzes.loading}/>}>{quizzes.loading?<div className="dash-empty">Loading quizzes…</div>:quizzes.error?<div className="dash-empty">{quizzes.error}</div>:!rows.length?<div className="dash-empty">There are no quizzes for your class and section.</div>:<div className="quiz-card-list">{rows.map(q=><article className="quiz-list-card" key={q.QuizID}><div className="quiz-list-main"><div className="quiz-badge"><ClipboardList size={20}/></div><div><h3>{q.Title}</h3><p>{q.SubjectName} · {q.ClassName} / {q.SectionName}</p>{q.Description&&<p>{q.Description}</p>}<small>{stamp(q.StartsAt)} – {stamp(q.EndsAt)} · {q.TimeLimitMinutes} min · {q.QuestionCount} questions · {q.TotalMarks||0} marks</small><br/><small>Deadline: {stamp(q.DeadlineAt)}</small></div></div><div className="quiz-card-side"><span className={`dash-pill ${q.QuizStatus==="COMPLETED"?"present":q.QuizStatus==="OVERDUE"?"absent":""}`}>{q.QuizStatus}</span>{q.Availability==="Available"||q.Availability==="InProgress"?<button className="dash-primary-btn" disabled={busy} onClick={()=>start(q)}>{q.Availability==="InProgress"?"Resume quiz":"Start quiz"}</button>:q.Availability==="Completed"?q.Percentage!=null?<strong>{q.ObtainedMarks} / {q.AttemptTotal} · {q.Percentage}%</strong>:<span>Submitted</span>:null}</div></article>)}</div>}</Panel>;
}

export function AdminQuizOverview(){const classes=useApi("/classes"),sections=useApi("/sections"),subjects=useApi("/subjects");const [filters,setFilters]=useState({classId:"",sectionId:"",subjectId:""});const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[detail,setDetail]=useState(null),notify=useNotify();const load=useCallback(async()=>{setLoading(true);try{setRows(await api("/quizzes/admin",{query:filters}));}catch(e){notify(e.message,"error");}finally{setLoading(false);}},[filters,notify]);useEffect(()=>{const t=setTimeout(()=>{api("/quizzes/admin",{query:filters}).then(setRows).catch(e=>notify(e.message,"error")).finally(()=>setLoading(false));},0);return()=>clearTimeout(t);},[filters,notify]);const sectionOpts=(sections.data||[]).filter(s=>!filters.classId||String(s.ClassID)===filters.classId).map(s=>({value:s.SectionID,label:s.SectionName}));
 return <Panel title="Quiz overview" sub="Published and draft quizzes across the school" right={<RefreshButton onClick={load} busy={loading}/>}>
  <div className="dash-filters"><Sel label="Class" value={filters.classId} onChange={v=>setFilters(x=>({...x,classId:v,sectionId:""}))} options={(classes.data||[]).map(c=>({value:c.ClassID,label:c.ClassName}))}/><Sel label="Section" value={filters.sectionId} onChange={v=>setFilters(x=>({...x,sectionId:v}))} options={sectionOpts}/><Sel label="Subject" value={filters.subjectId} onChange={v=>setFilters(x=>({...x,subjectId:v}))} options={(subjects.data||[]).map(s=>({value:s.SubjectID,label:s.SubjectName}))}/></div>
  {detail?<div className="quiz-detail"><button className="dash-ghost-btn" onClick={()=>setDetail(null)}>Back to quizzes</button><h3>{detail.quiz.Title} · Results</h3><div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Student</th><th>Roll no.</th><th>Marks</th><th>Percent</th><th>Submission</th><th>Status</th></tr></thead><tbody>{detail.rows.map(r=><tr key={r.AttemptID}><td>{r.StudentName}</td><td>{r.RollNumber}</td><td>{r.ObtainedMarks??"--"} / {r.TotalMarks}</td><td>{r.Percentage==null?"--":`${r.Percentage}%`}</td><td>{stamp(r.SubmittedAt)}</td><td>{r.Status}</td></tr>)}</tbody></table></div></div>:loading?<div className="dash-empty">Loading quizzes…</div>:!rows.length?<div className="dash-empty">No quizzes match these filters.</div>:<div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Quiz</th><th>Class / Section</th><th>Subject</th><th>Teacher ID</th><th>Schedule</th><th>Status</th><th>Attempts</th><th></th></tr></thead><tbody>{rows.map(q=><tr key={q.QuizID}><td className="strong">{q.Title}</td><td>{q.ClassName} / {q.SectionName}</td><td>{q.SubjectName}</td><td>{q.CreatedByUserID}</td><td>{stamp(q.StartsAt)}</td><td>{q.Status}</td><td>{q.SubmittedCount} / {q.AttemptCount}</td><td><button className="dash-ghost-btn" onClick={async()=>{try{setDetail({quiz:q,rows:await api(`/quizzes/admin/${q.QuizID}/results`)});}catch(e){notify(e.message,"error");}}}><Eye size={15}/> Results</button></td></tr>)}</tbody></table></div>}
 </Panel>;
}
