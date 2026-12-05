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
 const rowNames=new Set(),rowIds=new Set();let totalSeats=0,maxColumn=0;
 const rows=[];
 for(const [rowIndex,item] of value.rows.entries()){
  const id=String(item?.id||`row-${rowIndex+1}`).trim();
  const label=String(item?.label||"").trim().toUpperCase();
  const leftMargin=Number(item?.leftMargin??0),rightMargin=Number(item?.rightMargin??0),spacingAfter=Number(item?.spacingAfter??0);
  if(!/^[a-z0-9][a-z0-9-]{0,39}$/i.test(id)||rowIds.has(id)||!/^[A-Z0-9]{1,4}$/.test(label)||rowNames.has(label)||!Array.isArray(item?.seats)||item.seats.length>100||![leftMargin,rightMargin,spacingAfter].every(Number.isSafeInteger)||leftMargin<0||leftMargin>40||rightMargin<0||rightMargin>40||spacingAfter<0||spacingAfter>20)return {error:"Use unique row IDs and labels, no more than 100 seats per row, margins from 0 to 40 seats, and row spacing from 0 to 20 row heights."};
  rowIds.add(id);
  rowNames.add(label);const numbers=new Set(),positions=new Set(),seats=[];
  for(const seat of item.seats){
   const number=Number(seat?.number),position=Number(seat?.position),categoryId=String(seat?.categoryId||"");
   if(!Number.isSafeInteger(number)||number<1||number>999||!Number.isSafeInteger(position)||position<1||position>120||!categoryIds.has(categoryId))return {error:"Seat numbers, positions, or categories are invalid."};
   if(numbers.has(number)||positions.has(position))return {error:"Seat numbers and positions must be unique within each row."};
   numbers.add(number);positions.add(position);maxColumn=Math.max(maxColumn,position);seats.push({number,position,categoryId});
  }
  totalSeats+=seats.length;
  if(totalSeats>1800)return {error:"A screen can have up to 1,800 seats."};
  rows.push({id,label,leftMargin,rightMargin,spacingAfter,seats:seats.sort((a,b)=>a.position-b.position)});
 }
 if(totalSeats<1)return {error:"Add at least one seat to the screen."};
 const rawAisles=Array.isArray(value.aisles)?value.aisles:[];
 if(rawAisles.length>30)return {error:"A screen can have up to 30 vertical aisles."};
 const aisleIds=new Set();
 const aisles=[];
 for(const [index,item] of rawAisles.entries()){
  const id=String(item?.id||`aisle-${index+1}`).trim(),afterPosition=Number(item?.afterPosition),width=Number(item?.width);
  if(!/^[a-z0-9][a-z0-9-]{0,39}$/i.test(id)||aisleIds.has(id)||!Number.isSafeInteger(afterPosition)||afterPosition<0||afterPosition>120||!Number.isSafeInteger(width)||width<1||width>20)return {error:"Each aisle needs a unique ID and position (0 to 120) and a width from 1 to 20 seat spaces."};
  aisleIds.add(id);aisles.push({id,afterPosition,width});
 }
 const rawScreen=value.screen&&typeof value.screen==="object"?value.screen:{};
 const screen={width:Number(rawScreen.width??100),distance:Number(rawScreen.distance??34),alignment:String(rawScreen.alignment||"center")};
 if(!Number.isSafeInteger(screen.width)||screen.width<25||screen.width>200||!Number.isSafeInteger(screen.distance)||screen.distance<0||screen.distance>500||!["left","center","right"].includes(screen.alignment))return {error:"Screen width must be 25 to 200%, screen spacing 0 to 500 pixels, and alignment left, center, or right."};
 const presetName=String(value.presetName||"").trim();
 if(!presetName||presetName.length>80)return {error:"Enter a seat layout preset name from 1 to 80 characters."};
 const gridWidth=Math.max(maxColumn,...aisles.map(aisle=>aisle.afterPosition),1)+aisles.reduce((sum,aisle)=>sum+aisle.width,0)+Math.max(0,...rows.map(row=>row.leftMargin+row.rightMargin));
 if(gridWidth>200)return {error:"The combined seat grid, margins, and aisles cannot exceed 200 seat spaces."};
 return {layout:{columnCount:maxColumn,presetName,categories,rows,aisles,screen}};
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
 const screenName=String(body.screenName||"").trim();
 if(!screenName||screenName.length>100)return jsonError("Enter a screen name from 1 to 100 characters.");
 const result=validateLayout(body.layout);
 if(result.error)return jsonError(result.error);
 const layout=normalizeSeatLayout(result.layout);
 await ensureSeatLayoutSchema();
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const [screens]=await connection.execute("SELECT id,cinema_id,name FROM auditoriums WHERE id=? FOR UPDATE",[auditoriumId]);
  if(!screens[0]){await connection.rollback();return jsonError("Screen not found.",404)}
  const [duplicates]=await connection.execute("SELECT id FROM auditoriums WHERE cinema_id=? AND LOWER(name)=LOWER(?) AND id<>? LIMIT 1",[screens[0].cinema_id,screenName,auditoriumId]);
  if(duplicates.length){await connection.rollback();return jsonError("That screen name is already used in this cinema.",409)}
  if(screens[0].name!==screenName)await connection.execute("UPDATE auditoriums SET name=? WHERE id=?",[screenName,auditoriumId]);
  await connection.execute(`INSERT INTO auditorium_seat_layouts(auditorium_id,layout_json,updated_by_user_id) VALUES(?,?,?)
   ON DUPLICATE KEY UPDATE layout_json=VALUES(layout_json),updated_by_user_id=VALUES(updated_by_user_id)`,[auditoriumId,JSON.stringify(layout),user.id]);
  await writeAudit(connection,user.id,"seat_layout.updated","auditorium",auditoriumId,{screenName,presetName:layout.presetName,rows:layout.rows.length,seats:layout.rows.reduce((sum,row)=>sum+row.seats.length,0),categories:layout.categories.length});
  await connection.commit();
  return NextResponse.json({ok:true,layout,screenName});
 }catch{await connection.rollback();return jsonError("Could not save the seat layout.",500)}
 finally{connection.release()}
}


