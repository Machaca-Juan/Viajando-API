const {app,pool}=require('./app');
const port=Number(process.env.PORT||3000);
const server=app.listen(port,'0.0.0.0',()=>console.log('Viajando escuchando en el puerto',port));
function cerrar(){server.close(()=>pool.end().finally(()=>process.exit(0)));}
process.once('SIGTERM',cerrar);
process.once('SIGINT',cerrar);
