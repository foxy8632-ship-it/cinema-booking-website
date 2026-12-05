const CAT={
  normal:{id:"normal",name:"Normal",price:550,color:"#b42318"},
  honeymoon:{id:"honeymoon",name:"Honeymoon",price:650,color:"#7c3aed"},
  glsNormal:{id:"gls-normal",name:"Normal",price:240,color:"#b42318"},
  glsHoney:{id:"gls-honeymoon",name:"Honeymoon",price:260,color:"#7c3aed"},
  opera:{id:"opera-chair",name:"Opera Chair",price:700,color:"#e23c34"},
  sxHoney:{id:"screenx-honeymoon",name:"Honeymoon",price:370,color:"#7c3aed"},
  sxPremium:{id:"screenx-premium",name:"Premium",price:420,color:"#3730a3"},
  standard:{id:"standard",name:"Normal",price:280,color:"#b42318"},
  premium:{id:"premium",name:"Premium",price:310,color:"#3730a3"},
  ultimate:{id:"ultimate",name:"Ultimate",price:1400,color:"#aa00bd"},
  ultimateDouble:{id:"ultimate-double",name:"Ultimate Double",price:2800,color:"#c000d0"},
  custom:{id:"custom",name:"Normal",price:150,color:"#b42318"},
  customHoney:{id:"custom-honeymoon",name:"Honeymoon",price:300,color:"#7c3aed"},
  customOpera:{id:"custom-opera",name:"Opera Chair",price:250,color:"#e23c34"},
};
function splitBanks(n,left=1,right=17){return [...Array.from({length:n},(_,i)=>left+i),...Array.from({length:n},(_,i)=>right+i)]}
function makeRows(labels,columnCount,positionsForRow,categoryForSeat){return {columnCount,rows:labels.map((label,ri)=>{const positions=positionsForRow(label,ri);return {label,seats:positions.map((position,index)=>({number:index+1,position,categoryId:categoryForSeat(label,ri,position,index,positions)}))}})}}
const range=(start,count)=>Array.from({length:count},(_,i)=>start+i);
const inRange=(n,start,end)=>n>=start&&n<=end;
export function createDefaultSeatLayout(screenType,screenName=""){
  let type=String(screenType||"").toLowerCase();
  if(!type||type==="custom"){const n=String(screenName).trim().toLowerCase().replace(/\s+/g," ");const names={"4dx":"4dx","gls":"gls","screen x":"screen-x","led":"led","dolby atmos":"dolby-atmos","vip cinema":"vip-cinema","imax":"custom"};type=names[n]||type}
  if(type==="imax")type="custom";
  let categories,arrangement;
  if(type==="4dx"){
    categories=[CAT.normal,CAT.honeymoon];
    arrangement=makeRows(["G","F","E","D","C","B","A"],28,()=>[1,2,3,4,7,8,9,10,13,14,15,16,19,20,21,22,25,26,27,28],(row,_ri,pos)=>row==="D"&&inRange(pos,13,16)?"honeymoon":"normal");
  }else if(type==="gls"){
    categories=[CAT.glsNormal,CAT.glsHoney,CAT.opera];
    const counts=[7,10,12,13,14,14,14,14,14,14,14,14,14,8];
    arrangement=makeRows(["M","L","K","J","I","H","G","F","E","D","C","B","A","VP"],30,(_row,ri)=>ri===13?splitBanks(counts[ri],1,23):splitBanks(counts[ri]),(row,_ri,pos)=>{
      if(row==="VP")return "opera-chair";
      if(["C","B","A"].includes(row)&&(pos<=4||pos>=27))return "gls-honeymoon";
      if(["E","D"].includes(row)&&inRange(pos,12,19))return "opera-chair";
      return "gls-normal";
    });
  }else if(type==="screen-x"){
    categories=[CAT.sxHoney,CAT.sxPremium];
    arrangement=makeRows(["M","L","K","J","I","H","G","F","E","D","C","B","A"],24,(row,ri)=>ri===3?[...range(1,10),12,13,...range(15,10)]:range(1,22),(row,ri,pos)=>ri<=3&&!(row==="J"&&inRange(pos,12,13))?"screenx-honeymoon":inRange(pos,7,18)?"screenx-premium":"screenx-honeymoon");
  }else if(type==="led"||type==="dolby-atmos"){
    categories=[CAT.standard,CAT.premium];
    const isLed=type==="led";
    arrangement=makeRows(["K","J","I","H","G","F","E","D","C","B","A"],22,()=>[...range(1,10),...range(13,10)],(_row,ri,pos)=>ri>=(isLed?6:5)&&inRange(pos,isLed?7:8,isLed?16:15)?"premium":"standard");
  }else if(type==="vip-cinema"){
    categories=[CAT.ultimate,CAT.ultimateDouble];
    const pairs=[2,8,14,20,26,32];
    arrangement=makeRows(["E","D","C","B","A"],36,row=>row==="A"?[14,15,20,21,26,27,32,33]:pairs.flatMap(start=>[start,start+1]),row=>row==="E"?"ultimate-double":"ultimate");
  }else{
    categories=[CAT.custom,CAT.customHoney,CAT.customOpera];
    arrangement=makeRows(["E","D","C","B","A"],14,()=>range(1,10),(_row,ri,pos)=>ri===0?"custom-opera":ri===4&&inRange(pos,5,7)?"custom-honeymoon":"custom");
  }
  return {
    columnCount:arrangement.columnCount,
    categories:categories.map(item=>({...item})),
    aisles:[],
    screen:{width:100,distance:34,alignment:"center"},
    rows:arrangement.rows.map((row,index)=>({...row,id:`row-${index+1}`,leftMargin:0,rightMargin:0,spacingAfter:0})),
  };
}
export function normalizeSeatLayout(layout){
  const rows=Array.isArray(layout?.rows)?layout.rows:[];
  const categories=Array.isArray(layout?.categories)?layout.categories:[];
  const screen=layout?.screen&&typeof layout.screen==="object"?layout.screen:{};
  return {
    columnCount:Number(layout?.columnCount||1),
    presetName:String(layout?.presetName||"Screen layout"),
    categories:categories.map(item=>({...item})),
    screen:{width:Number(screen.width??100),distance:Number(screen.distance??34),alignment:["left","center","right"].includes(screen.alignment)?screen.alignment:"center"},
    aisles:(Array.isArray(layout?.aisles)?layout.aisles:[]).map((aisle,index)=>({id:String(aisle.id||`aisle-${index+1}`),afterPosition:Number(aisle.afterPosition)||0,width:Number(aisle.width)||1})),
    rows:rows.map((row,index)=>({
      id:String(row.id||`row-${index+1}`),
      label:row.label,
      leftMargin:Number(row.leftMargin)||0,
      rightMargin:Number(row.rightMargin)||0,
      spacingAfter:Number(row.spacingAfter)||0,
      seats:[...(Array.isArray(row.seats)?row.seats:[])].sort((a,b)=>Number(a.position)-Number(b.position)).map(seat=>({...seat})),
    })),
  };
}

export function getSeatMapGeometry(layout){
  if(!layout||!Array.isArray(layout.rows))return {columnCount:1,rows:[]};
  const aisles=Array.isArray(layout.aisles)?layout.aisles:[];
  const maxSeatPosition=Math.max(1,...layout.rows.flatMap(row=>(row.seats||[]).map(seat=>Number(seat.position)||0)));
  const maxAislePosition=Math.max(0,...aisles.map(aisle=>Number(aisle.afterPosition)||0));
  const baseColumns=Math.max(Number(layout.columnCount)||1,maxSeatPosition,maxAislePosition);
  const aisleColumns=aisles.reduce((sum,aisle)=>sum+Math.max(0,Number(aisle.width)||0),0);
  const rows=layout.rows.map(row=>{
    const leftMargin=Math.max(0,Number(row.leftMargin)||0);
    const rightMargin=Math.max(0,Number(row.rightMargin)||0);
    const seats=(row.seats||[]).map(seat=>{
      const position=Number(seat.position)||1;
      const basePosition=leftMargin+position;
      const shift=aisles.reduce((sum,aisle)=>sum+(Number(aisle.afterPosition)<basePosition?Number(aisle.width)||0:0),0);
      return {...seat,displayColumn:basePosition+shift};
    });
    return {label:row.label,columnCount:leftMargin+baseColumns+rightMargin+aisleColumns,spacingAfter:Math.max(0,Number(row.spacingAfter)||0),seats};
  });
  return {columnCount:Math.max(1,...rows.map(row=>row.columnCount)),rows};
}
export function makeShowtimeSeats(layout,prices={}){
  const categories=new Map(layout.categories.map(item=>[item.id,item]));
  const geometry=getSeatMapGeometry(layout);
  const geometryByRow=new Map(geometry.rows.map(row=>[row.label,row]));
  return layout.rows.flatMap((row,rowIndex)=>{
    const positions=new Map((geometryByRow.get(row.label)?.seats||[]).map(seat=>[Number(seat.number),seat.displayColumn]));
    return row.seats.map(seat=>{const category=categories.get(seat.categoryId);return {rowLabel:row.label,rowOrder:rowIndex+1,seatNumber:Number(seat.number),columnPosition:Number(positions.get(Number(seat.number))||seat.position),category:category?.name||"Normal",categoryColor:category?.color||"#58616f",price:Number(prices[category?.name]??category?.price)}});
  });
}


