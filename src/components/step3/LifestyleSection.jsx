import WeightInput from "./WeightInput";
import ActivitySlider from "./ActivitySlider";

export default function LifestyleSection({ formData, onFieldChange, errors }){

const update = (field, value) => onFieldChange(field, value);

return(

<div className="space-y-10">

<WeightInput

value={formData.targetWeight}
onChange={(value) => update("targetWeight", value)}
error={errors.targetWeight}

/>

<ActivitySlider

activity={formData.activityScore}
setActivity={(value) => update("activityScore", value)}
error={errors.activityScore}

/>

<div>

<label htmlFor="typicalDay" className="block text-sm font-semibold uppercase text-gray-700 mb-3">

Describe your Typical Day

</label>

<textarea

rows={4}
maxLength={2000}

value={formData.typicalDay}
id="typicalDay"
name="typicalDay"
aria-invalid={errors.typicalDay ? "true" : undefined}
aria-describedby={errors.typicalDay ? "typicalDay-error" : undefined}

onChange={(e)=>update("typicalDay", e.target.value)}

placeholder="e.g Office job, walk 30 mins daily, 3 gym sessions per week..."

className="w-full rounded-2xl bg-gray-100 p-5 resize-none outline-none focus:ring-2 focus:ring-green-600"

/>

{errors.typicalDay && (
  <p id="typicalDay-error" role="alert" className="mt-2 text-sm text-red-700">
    {errors.typicalDay}
  </p>
)}

</div>

</div>

);

}
