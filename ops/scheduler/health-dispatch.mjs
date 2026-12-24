export async function runScheduledHealth(env,scheduledTime){
 if(env.NORDL_HEALTH_ENABLED!=='1')return {disabled:true};
 if(!Number.isFinite(scheduledTime)||typeof env.NEXUS_HEALTH?.run!=='function')throw Error('Health scheduler unavailable');
 return env.NEXUS_HEALTH.run(scheduledTime);
}
