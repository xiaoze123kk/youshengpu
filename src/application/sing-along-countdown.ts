/** Only delays transport start; never estimates or advances music position. */
export class SingAlongCountdown{
 private timer:ReturnType<typeof setTimeout>|null=null;
 constructor(private readonly update:(seconds:number|null)=>void){}
 start(complete:()=>void){
  this.cancel();
  let remaining=5;
  this.update(remaining);
  const step=()=>{
   remaining--;
   if(remaining===0){this.timer=null;this.update(null);complete();return;}
   this.update(remaining);this.timer=setTimeout(step,1000);
  };
  this.timer=setTimeout(step,1000);
 }
 cancel(){
  if(this.timer===null)return;
  clearTimeout(this.timer);this.timer=null;this.update(null);
 }
}
