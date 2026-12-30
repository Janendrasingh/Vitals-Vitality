const labels=[
"Sedentary",
"Light",
"Moderate",
"Active",
"Vigorous",
];

export default function ActivitySlider({
  activity,
  setActivity,
  error,
}){

const activityScore = typeof activity === "number" && Number.isFinite(activity)
  ? activity
  : typeof activity === "string" && activity.trim() && Number.isFinite(Number(activity))
    ? Number(activity)
    : null;
const hasValidActivityScore = Number.isInteger(activityScore) && activityScore >= 0 && activityScore <= 100;
const getLabel=()=>{

if(!hasValidActivityScore) return "Choose activity level";
if(activityScore<=20) return "Sedentary";
if(activityScore<=40) return "Light";
if(activityScore<=60) return "Moderately Active";
if(activityScore<=80) return "Active";

return "Vigorous";

};

return(

<div>

<div className="flex justify-between items-center mb-4">

<label htmlFor="activityScore" className="text-sm font-semibold uppercase">

Daily Activity Level

</label>

<span className="text-2xl font-bold text-green-700">

{getLabel()}

</span>

</div>

<input

type="range"
id="activityScore"
name="activityScore"
min="0"
max="100"
step="1"
value={hasValidActivityScore ? activityScore : ""}
aria-invalid={error ? "true" : undefined}
aria-describedby={error ? "activityScore-error" : undefined}
onChange={(e)=>setActivity(Number(e.target.value))}
className="w-full accent-green-700 cursor-pointer"

/>

<div className="flex justify-between mt-3 text-xs uppercase text-gray-400">

{

labels.map(item=>(

<span key={item}>{item}</span>

))

}

</div>

{error && (
  <p id="activityScore-error" role="alert" className="mt-2 text-sm text-red-700">
    {error}
  </p>
)}

</div>

);

}