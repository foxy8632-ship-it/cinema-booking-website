"use client";
import { useEffect,useMemo,useState } from "react";
import { formatMoney } from "@/lib/format";
import { createDefaultSeatLayout } from "@/lib/seat-layouts";
import { readApiResponse } from "@/lib/api-response";

const PRESETS=[["4dx","4DX"],["gls","GLS"],["screen-x","Screen X"],["led","LED"],["dolby-atmos","Dolby Atmos"],["vip-cinema","VIP Cinema"],["custom","Normal screen"]];
const clone=value=>JSON.parse(JSON.stringify(value));
const maxPosition=row=>Math.max(0,...row.seats.map(seat=>Number(seat.position)||0));
function nextRowLabel(rows){for(let i=0;i<26;i++){const label=String.fromCharCode(65+i);if(!rows.some(row=>row.label===label))return label}for(let i=0;i<100;i++){const label="R"+(i+1);if(!rows.some(row=>row.label===label))return label}return ""}

export default function AdminSeatLayoutsManager(){
 const [cinemas,setCinemas]=useState([]);
 const [selectedId,setSelectedId]=useState("");
 const [layout,setLayout]=useState(null);
 const [initialLayout,setInitialLayout]=useState(null);
 const [hasSavedLayout,setHasSavedLayout]=useState(false);
 const [tab,setTab]=useState("rows");
 const [presetId,setPresetId]=useState("");
 const [aisleDrafts,setAisleDrafts]=useState({});
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const dirty=Boolean(layout&&initialLayout&&JSON.stringify(layout)!==JSON.stringify(initialLayout));
 const screens=useMemo(()=>cinemas.flatMap(cinema=>cinema.auditoriums.map(screen=>({...screen,cinema_name:cinema.name,city:cinema.city}))),[cinemas]);
 const selectedScreen=screens.find(screen=>String(screen.id)===selectedId);
 const categoryMap=useMemo(()=>new Map((layout?.categories||[]).map(category=>[category.id,category])),[layout]);

 useEffect(()=>{
  let active=true;
  fetch("/api/admin/seat-layouts")
   .then(async response=>readApiResponse(response,"Could not load the screen seat layouts."))
   .then(data=>{
    if(!active)return;
    const items=data.cinemas||[];
    setCinemas(items);
    const first=items.flatMap(cinema=>cinema.auditoriums||[])[0];
    if(first){setSelectedId(String(first.id));setLayout(clone(first.layout));setInitialLayout(clone(first.layout));setHasSavedLayout(first.has_saved_layout);setPresetId(first.screen_type||"custom")}
    else{setSelectedId("");setLayout(null);setInitialLayout(null)}
   })
   .catch(e=>{if(active)setError(e.message)})
   .finally(()=>{if(active)setLoading(false)});
  return ()=>{active=false};
 },[]);

 function selectScreen(id){
  if(String(id)===selectedId)return;
  if(dirty&&!window.confirm("Discard your unsaved seat layout changes?"))return;
  const screen=screens.find(item=>String(item.id)===String(id));
  if(!screen)return;
  setSelectedId(String(screen.id));setLayout(clone(screen.layout));setInitialLayout(clone(screen.layout));setHasSavedLayout(screen.has_saved_layout);setPresetId(screen.screen_type||"custom");setAisleDrafts({});setError("");setMessage("");
 }
 function changeLayout(change){
  setLayout(current=>{if(!current)return current;const next=clone(current);change(next);next.columnCount=Math.max(1,...next.rows.map(maxPosition));return next});
  setMessage("");setError("");
 }
 function applyPreset(){
  if(dirty&&!window.confirm("Replace this draft with the selected reference layout?"))return;
  const next=createDefaultSeatLayout(presetId,selectedScreen?.name||"");
  setLayout(next);setError("");setMessage("Preset loaded. Save the layout to use it for future showtimes.");
 }
 function addRow(){
  changeLayout(next=>{const label=nextRowLabel(next.rows);if(!label)return;next.rows.push({label,seats:[{number:1,position:1,categoryId:next.categories[0].id}]})});
 }
 function removeRow(index){
  if(layout.rows.length<=1){setError("A screen must keep at least one seat row.");return}
  if(!window.confirm("Delete row "+layout.rows[index].label+" and its seats from future showtimes?"))return;
  changeLayout(next=>next.rows.splice(index,1));
 }
 function moveRow(index,offset){
  const target=index+offset;if(target<0||target>=layout.rows.length)return;
  changeLayout(next=>{const [row]=next.rows.splice(index,1);next.rows.splice(target,0,row)});
 }
 function updateRowLabel(index,value){
  const label=value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,4);
  changeLayout(next=>{next.rows[index].label=label});
 }
 function addSeat(rowIndex){
  if(maxPosition(layout.rows[rowIndex])>=60){setError("A row can use grid positions 1 through 60.");return}
  changeLayout(next=>{const row=next.rows[rowIndex];row.seats.push({number:Math.max(0,...row.seats.map(seat=>Number(seat.number)))+1,position:maxPosition(row)+1,categoryId:next.categories[0].id})});
 }
 function removeSeat(rowIndex,seatIndex){
  if(layout.rows[rowIndex].seats.length<=1){setError("Remove the whole row if it should have no seats.");return}
  changeLayout(next=>next.rows[rowIndex].seats.splice(seatIndex,1));
 }
 function updateSeat(rowIndex,seatIndex,field,value){
  changeLayout(next=>{
   const row=next.rows[rowIndex],seat=row.seats[seatIndex];
   if(field==="position"){
    const position=Math.max(1,Math.min(60,Number(value)||1));
    const other=row.seats.findIndex((item,index)=>index!==seatIndex&&Number(item.position)===position);
    if(other>=0)row.seats[other].position=Number(seat.position);
    seat.position=position;
   }else if(field==="number")seat.number=Math.max(1,Math.min(999,Number(value)||1));
   else seat.categoryId=value;
  });
 }
 function insertAisle(rowIndex){
  const row=layout.rows[rowIndex],after=Number(aisleDrafts[row.label]||maxPosition(row));
  if(!Number.isSafeInteger(after)||after<1||after>=60){setError("Choose a grid position from 1 to 59 for the aisle.");return}
  changeLayout(next=>next.rows[rowIndex].seats.forEach(seat=>{if(Number(seat.position)>after)seat.position=Number(seat.position)+1}));
  setAisleDrafts(current=>({...current,[row.label]:""}));
 }
 function addCategory(){
  if(layout.categories.length>=10){setError("A screen can have up to 10 seat categories.");return}
  const id="category-"+crypto.randomUUID().replaceAll("-","").slice(0,16);
  changeLayout(next=>next.categories.push({id,name:"New category",price:300,color:"#7c3aed"}));
  setTab("categories");
 }
 function updateCategory(id,field,value){
  changeLayout(next=>{const item=next.categories.find(category=>category.id===id);if(!item)return;if(field==="price")item.price=value===""?"":Math.max(0,Math.min(100000000,Number(value)));else item[field]=value});
 }
 function deleteCategory(category){
  if(layout.categories.length<=1){setError("Keep at least one seat category.");return}
  const used=layout.rows.some(row=>row.seats.some(seat=>seat.categoryId===category.id));
  if(used){setError("Reassign seats from "+category.name+" before deleting the category.");return}
  if(!window.confirm("Delete the unused "+category.name+" category?"))return;
  changeLayout(next=>{next.categories=next.categories.filter(item=>item.id!==category.id)});
 }
 async function save(){
  setError("");setMessage("");
  if(!layout||!selectedId)return;
  setSaving(true);
  try{
   const response=await fetch("/api/admin/seat-layouts",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({auditoriumId:Number(selectedId),layout})});
   const data=await readApiResponse(response,"Could not save the seat layout.");
   setLayout(clone(data.layout));setInitialLayout(clone(data.layout));setHasSavedLayout(true);
   setCinemas(current=>current.map(cinema=>({...cinema,auditoriums:cinema.auditoriums.map(screen=>String(screen.id)===selectedId?{...screen,layout:clone(data.layout),has_saved_layout:true}:screen)})));
   setMessage("Seat layout saved. New showtimes for this screen will use it; existing showtimes keep their current seats.");
  }catch(e){setError(e.message)}
  finally{setSaving(false)}
 }
 const seatsCount=layout?.rows.reduce((sum,row)=>sum+row.seats.length,0)||0;
 if(loading)return <section className="admin-panel"><p className="muted">Loading seat layouts...</p></section>;
 return <>
  <section className="admin-panel seat-layout-toolbar">
   <div><h2>Choose a screen</h2><p className="field-help">Each cinema screen has its own layout template. Saving changes the seats used when you create future showtimes.</p></div>
   <div className="seat-layout-screen-select"><label>Cinema screen<select value={selectedId} onChange={event=>selectScreen(event.target.value)}>{cinemas.map(cinema=><optgroup key={cinema.id} label={cinema.name+" - "+cinema.city}>{cinema.auditoriums.map(screen=><option key={screen.id} value={screen.id}>{screen.name} - {screen.screen_type_name||screen.screen_type}{screen.status==="inactive"?" (inactive)":""}</option>)}</optgroup>)}</select></label>
   {selectedScreen&&<span className="screen-type-tag">{selectedScreen.cinema_name} · {selectedScreen.screen_type_name||selectedScreen.screen_type} · {seatsCount} seats</span>}</div>
   {!screens.length&&<p className="muted">Create a cinema screen first in Admin &gt; Cinemas.</p>}
  </section>
  {error&&<div className="notice notice-error">{error}</div>}{message&&<div className="notice notice-success">{message}</div>}
  {layout&&selectedScreen&&<section className="admin-panel seat-layout-editor">
   <div className="seat-layout-editor-heading"><div><p className="eyebrow">SEAT LAYOUT</p><h2>{selectedScreen.name}</h2><span className="field-help">{hasSavedLayout?"Custom layout saved":"Showing the reference preset; save after making changes."}</span></div>
    <div className="seat-layout-save"><label>Reference preset<select value={presetId} onChange={event=>setPresetId(event.target.value)}>{PRESETS.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label><button className="button button-small button-quiet" type="button" onClick={applyPreset}>Load preset</button><button className="button button-small" disabled={saving||!dirty} onClick={save}>{saving?"Saving...":"Save layout"}</button></div>
   </div>
   <div className="seat-editor-tabs" role="tablist" aria-label="Seat layout settings">
    <button type="button" role="tab" aria-selected={tab==="rows"} className={tab==="rows"?"active":""} onClick={()=>setTab("rows")}>Seat rows</button>
    <button type="button" role="tab" aria-selected={tab==="categories"} className={tab==="categories"?"active":""} onClick={()=>setTab("categories")}>Seat categories &amp; prices</button>
   </div>
   <div className="seat-layout-preview"><div className="screen-label"><span>SCREEN</span></div><div className="seat-layout-preview-grid">{layout.rows.map(row=><div className="seat-layout-preview-row" key={row.label}><strong>{row.label}</strong><div className="seat-layout-preview-cells" style={{"--layout-columns":layout.columnCount}}>{[...row.seats].sort((a,b)=>a.position-b.position).map(seat=>{const category=categoryMap.get(seat.categoryId);return <span title={row.label+seat.number+" · "+(category?.name||"")+" · "+formatMoney(category?.price||0)} key={seat.number} style={{gridColumn:seat.position,"--preview-seat-color":category?.color||"#58616f"}}>{seat.number}</span>})}</div><strong>{row.label}</strong></div>)}</div></div>
   {tab==="rows"?<div className="seat-row-editor">
    <div className="seat-row-editor-heading"><div><h3>Arrange seats by row</h3><p className="field-help">Set seat numbers and grid positions to create aisles and gaps. Changing a position onto another seat swaps them.</p></div><button className="button button-small" type="button" onClick={addRow}>Add row</button></div>
    {layout.rows.map((row,rowIndex)=><article className="seat-row-card" key={row.label+"-"+rowIndex}>
     <div className="seat-row-card-heading"><label>Row label<input maxLength={4} value={row.label} onChange={event=>updateRowLabel(rowIndex,event.target.value)} /></label><span>{row.seats.length} seats</span><div><button className="button button-small button-quiet" type="button" disabled={rowIndex===0} onClick={()=>moveRow(rowIndex,-1)} aria-label={"Move row "+row.label+" up"}>Up</button><button className="button button-small button-quiet" type="button" disabled={rowIndex===layout.rows.length-1} onClick={()=>moveRow(rowIndex,1)} aria-label={"Move row "+row.label+" down"}>Down</button><button className="button button-small button-danger" type="button" onClick={()=>removeRow(rowIndex)}>Remove row</button></div></div>
     <div className="seat-row-card-seats">{[...row.seats].sort((a,b)=>a.position-b.position).map(seat=>{const seatIndex=row.seats.indexOf(seat);return <div className="seat-layout-seat-card" key={seat.number+"-"+seatIndex}>
      <div className="seat-layout-seat-card-title"><span style={{backgroundColor:categoryMap.get(seat.categoryId)?.color||"#58616f"}}></span><strong>{row.label}{seat.number}</strong><button className="icon-button" type="button" onClick={()=>removeSeat(rowIndex,seatIndex)} disabled={row.seats.length<=1} aria-label={"Remove seat "+row.label+seat.number}>Remove</button></div>
      <label>Seat number<input type="number" min="1" max="999" value={seat.number} onChange={event=>updateSeat(rowIndex,seatIndex,"number",event.target.value)} /></label>
      <label>Grid position<input type="number" min="1" max="60" value={seat.position} onChange={event=>updateSeat(rowIndex,seatIndex,"position",event.target.value)} /></label>
      <label>Category<select value={seat.categoryId} onChange={event=>updateSeat(rowIndex,seatIndex,"categoryId",event.target.value)}>{layout.categories.map(category=><option value={category.id} key={category.id}>{category.name} · {formatMoney(category.price||0)}</option>)}</select></label>
     </div>})}</div>
     <div className="seat-row-card-actions"><button className="button button-small button-quiet" type="button" onClick={()=>addSeat(rowIndex)}>Add seat</button><label>Insert aisle after grid position<input type="number" min="1" max="59" value={aisleDrafts[row.label]??maxPosition(row)} onChange={event=>setAisleDrafts(current=>({...current,[row.label]:event.target.value}))} /></label><button className="button button-small button-quiet" type="button" onClick={()=>insertAisle(rowIndex)}>Insert aisle</button></div>
    </article>)}
   </div>:<div className="seat-category-editor">
    <div className="seat-row-editor-heading"><div><h3>Seat categories and prices</h3><p className="field-help">Each category has a customer-facing label, ticket price in THB, and seat color.</p></div><button className="button button-small" type="button" onClick={addCategory} disabled={layout.categories.length>=10}>Add category</button></div>
    {layout.categories.map(category=>{const used=layout.rows.reduce((sum,row)=>sum+row.seats.filter(seat=>seat.categoryId===category.id).length,0);return <article className="seat-category-card" key={category.id}>
     <label>Category name<input maxLength={40} value={category.name} onChange={event=>updateCategory(category.id,"name",event.target.value)} /></label>
     <label>Ticket price (THB)<input type="number" min="1" max="99999999" step="1" value={category.price} onChange={event=>updateCategory(category.id,"price",event.target.value)} /></label>
     <label>Seat color<input type="color" value={category.color} onChange={event=>updateCategory(category.id,"color",event.target.value)} /></label>
     <span>{used} seats use this category</span><button className="button button-small button-danger" type="button" disabled={used>0||layout.categories.length<=1} title={used>0?"Reassign seats before removing this category":undefined} onClick={()=>deleteCategory(category)}>Delete</button>
    </article>})}
   </div>}
   <div className="seat-layout-footer"><span className="field-help">{dirty?"Unsaved changes":hasSavedLayout?"Layout saved":"Default preset not saved yet"} · Existing showtimes retain their current seat map and prices.</span><button className="button" disabled={saving||!dirty} onClick={save}>{saving?"Saving...":"Save layout"}</button></div>
  </section>}
 </>;
}






