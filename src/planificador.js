// Una parada equivale a una unidad del precio indicado en la ficha.
function proponer(lugares,dias,presupuesto,preferidas=[]) {
  const categorias=new Set(preferidas);
  const elegibles=lugares.filter(l=>l.precioCentimos!=null && l.precioCentimos<=presupuesto);
  const opciones=[];
  const firmas=new Set();
  for(const estrategia of ['ECONOMICA','VARIADA']){
    let saldo=presupuesto;
    const visitas=new Map(), usados=new Set(), paradas=[];
    for(let ronda=0;ronda<3;ronda++){
      for(let dia=1;dia<=dias;dia++){
        const candidatos=elegibles.filter(l=>!usados.has(l.id)&&l.precioCentimos<=saldo);
        if(!candidatos.length) break;
        candidatos.sort((a,b)=>{
          const interes=Number(categorias.has(b.categoriaId))-Number(categorias.has(a.categoriaId));
          const diversidad=(visitas.get(a.categoriaId)||0)-(visitas.get(b.categoriaId)||0);
          if(estrategia==='VARIADA') return interes || diversidad || b.precioCentimos-a.precioCentimos || a.id-b.id;
          return a.precioCentimos-b.precioCentimos || interes || a.id-b.id;
        });
        const l=candidatos[0];
        usados.add(l.id);visitas.set(l.categoriaId,(visitas.get(l.categoriaId)||0)+1);
        saldo-=l.precioCentimos;
        paradas.push({dia,orden:ronda+1,lugarId:l.id,nombre:l.nombre,latitud:l.latitud,longitud:l.longitud,costoCentimos:l.precioCentimos});
      }
    }
    paradas.sort((a,b)=>a.dia-b.dia || a.orden-b.orden);
    const firma=paradas.map(p=>p.dia+':'+p.lugarId).join(',');
    if(!paradas.length || firmas.has(firma)) continue;
    firmas.add(firma);
    opciones.push({estrategia,paradas,totalCentimos:presupuesto-saldo,saldoCentimos:saldo,
      subtotales:Array.from({length:dias},(_,i)=>({dia:i+1,costoCentimos:paradas.filter(p=>p.dia===i+1).reduce((s,p)=>s+p.costoCentimos,0)}))});
  }
  return opciones;
}
module.exports={proponer};
