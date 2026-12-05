import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";
import { createDefaultSeatLayout, normalizeSeatLayout } from "@/lib/seat-layouts";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";

function validateLayout(value){
 if(!value||typeof value!=="object"||!Array.isArray(value.categories)||!Array.isArray(value.rows))return {error:"Provide seat rows and seat categories."};
 if(value.categories.length<1||value.categories.length>10)return {error:"A layout must have between 1 and 10 seat categories."};
 const categoryIds=new Set(),categoryNames=new Set();
 const categories=[];
 for(const item of value.categories){
  const id=String(item?.id||"").trim(),name=String(item?.name||"").trim(),price=Number(item?.price),color=String(item?.color||"");
  if(!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)||!name||name.length>40||!Number.isSafeInteger(price)||price<1||price>99999999||!/^#[0-9a-fA-F]{6}$/.test(color))return {error:"Check each category name, color, and whole-number price."};
  const nameKey=name.toLocaleLowerCase();
  if(categoryIds.has(id)||categoryNames.has(nameKey))return {error:"Category IDs and names must be unique."};
  categoryIds.add(id);categoryNames.add(nameKey);categories.push({id,name,price,color});
 }
 if(value.rows.length<1||value.rows.length>60)return {error:"A layout must have between 1 and 60 rows."};
 const rowNames=new Set();let totalSeats=0,maxColumn=0;
 const rows=[];
 for(const item of value.rows){
  const label=String(item?.label||"").trim().toUpperCase();
  if(!/^[A-Z0-9]{1,4}$/.test(label)||rowNames.has(label)||!Array.isArray(item?.seats)||item.seats.length<1||item.seats.length>100)return {error:"Use unique row labels and add at least one seat to every row."};
  rowNames.add(label);const numbers=new Set(),positions=new Set(),seats=[];
  for(const seat of item.seats){
   const number=Number(seat?.number),position=Number(seat?.position),categoryId=String(seat?.categoryId||"");
   if(!Number.isSafeInteger(number)||number<1||number>999||!Number.isSafeInteger(position)||position<1||position>60||!categoryIds.has(categoryId))return {error:"Seat numbers, positions, or categories are invalid."};
   if(numbers.has(number)||positions.has(position))return {error:"Seat numbers and positions must be unique within each row."};
   numbers.add(number);positions.add(position);maxColumn=Math.max(maxColumn,position);seats.push({number,position,categoryId});
  }
  totalSeats+=seats.length;
  if(totalSeats>1800)return {error:"A screen can have up to 1,800 seats."};
  rows.push({label,seats:seats.sort((a,b)=>a.position-b.position)});
 }
 return {layout:{columnCount:maxColumn,categories,rows}};
}

export async function GET(request){
 const {error}=await requirePermission(request,"showtime:manage");
 if(error)return error;
 try{
  await ensureScreenTypeCatalog();await ensureSeatLayoutSchema();
  const [[screens],[saved]] = await Promise.all([
   pool.execute(`SELECT c.id AS cinema_id,c.name AS cinema_name,c.city,a.id AS auditorium_id,a.name AS auditorium_name,a.screen_type,a.status AS auditorium_status,st.name AS screen_type_name
    FROM cinemas c JOIN auditoriums a ON a.cinema_id=c.id LEFT JOIN screen_types st ON st.id=a.screen_type
    WHERE c.status='active' ORDER BY c.display_order,c.name,a.name`),
   pool.execute("SELECT auditorium_id,layout_json,updated_at FROM auditorium_seat_layouts"),
  ]);
  const savedByScreen=new Map(saved.map(row=>[String(row.auditorium_id),row]));
  const cinemas=new Map();
  for(const screen of screens){
   const key=String(screen.cinema_id);
   if(!cinemas.has(key))cinemas.set(key,{id:screen.cinema_id,name:screen.cinema_name,city:screen.city,auditoriums:[]});
   const stored=savedByScreen.get(String(screen.auditorium_id));
   const layout=parseStoredSeatLayout(stored?.layout_json);
   cinemas.get(key).auditoriums.push({
    id:screen.auditorium_id,name:screen.auditorium_name,screen_type:screen.screen_type,screen_type_name:screen.screen_type_name,status:screen.auditorium_status,
    has_saved_layout:Boolean(layout),layout:layout||createDefaultSeatLayout(screen.screen_type,screen.auditorium_name),updated_at:stored?.updated_at||null,
   });
  }
  return NextResponse.json({cinemas:[...cinemas.values()]});
 }catch{return jsonError("Could not load seat layouts.",500)}
}

export async function PUT(request){
 const {user,error}=await requirePermission(request,"showtime:manage");
 if(error)return error;
 const body=await request.json().catch(()=>({}));
 const auditoriumId=Number(body.auditoriumId);
 if(!Number.isSafeInteger(auditoriumId)||auditoriumId<1)return jsonError("Choose a screen.");
 const result=validateLayout(body.layout);
 if(result.error)return jsonError(result.error);
 const layout=normalizeSeatLayout(result.layout);
 await ensureSeatLayoutSchema();
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const [screens]=await connection.execute("SELECT id FROM auditoriums WHERE id=? FOR UPDATE",[auditoriumId]);
  if(!screens[0]){await connection.rollback();return jsonError("Screen not found.",404)}
  await connection.execute(`INSERT INTO auditorium_seat_layouts(auditorium_id,layout_json,updated_by_user_id) VALUES(?,?,?)
   ON DUPLICATE KEY UPDATE layout_json=VALUES(layout_json),updated_by_user_id=VALUES(updated_by_user_id)`,[auditoriumId,JSON.stringify(layout),user.id]);
  await writeAudit(connection,user.id,"seat_layout.updated","auditorium",auditoriumId,{rows:layout.rows.length,seats:layout.rows.reduce((sum,row)=>sum+row.seats.length,0),categories:layout.categories.length});
  await connection.commit();
  return NextResponse.json({ok:true,layout});
 }catch{await connection.rollback();return jsonError("Could not save the seat layout.",500)}
 finally{connection.release()}
}



