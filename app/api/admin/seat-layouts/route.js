import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { jsonError } from "@/lib/http";
import { createDefaultSeatLayout, normalizeSeatLayout } from "@/lib/seat-layouts";
import { ensureSeatLayoutSchema, parseStoredSeatLayout } from "@/lib/seat-layout-schema";
import { ensureScreenTypeCatalog } from "@/lib/screen-type-catalog";
import { validateSeatLayout } from "@/lib/seat-layout-validation";
import { applyLayoutToUnbookedShowtime } from "@/lib/showtime-seat-layouts";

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
 const result=validateSeatLayout(body.layout);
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
  const [upcomingShowtimes]=await connection.execute(`SELECT id FROM showtimes WHERE auditorium_id=? AND status='scheduled' AND start_at>NOW() ORDER BY id FOR UPDATE`,[auditoriumId]);
  let updatedShowtimeCount=0;
  let preservedShowtimeCount=0;
  for(const showtime of upcomingShowtimes){
   const result=await applyLayoutToUnbookedShowtime(connection,showtime.id,layout);
   if(result.updated)updatedShowtimeCount+=1;
   else preservedShowtimeCount+=1;
  }
  await writeAudit(connection,user.id,"seat_layout.updated","auditorium",auditoriumId,{screenName,presetName:layout.presetName,rows:layout.rows.length,seats:layout.rows.reduce((sum,row)=>sum+row.seats.length,0),categories:layout.categories.length});
  await connection.commit();
  return NextResponse.json({ok:true,layout,screenName,updatedShowtimeCount,preservedShowtimeCount});
 }catch{await connection.rollback();return jsonError("Could not save the seat layout.",500)}
 finally{connection.release()}
}


