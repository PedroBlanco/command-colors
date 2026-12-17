/** A single bounded budget shared by the private TLS listener (not an Internet quota). */
export function createPilotLoginBudget(clock=Date.now) {
  let credits=12, updated=clock(), pending=0;
  return function reserve() {
    const now=clock();
    credits=Math.min(12, credits+Math.max(0,now-updated)/5000);
    updated=Math.max(now,updated);
    if(pending>=2||credits<1)return null;
    credits--;
    pending++;
    let released=false;
    return ()=>{
      if(!released){released=true;pending--;}
    };
  };
}
