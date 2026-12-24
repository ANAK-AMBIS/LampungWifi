'use client'

import { useState } from 'react'
import { SelectField } from './FormControls'

export function FilterSelect({ label, name, defaultValue, options }) {
  const [value, setValue] = useState(defaultValue)

  return (
    <div className="field">
      <span>{label}</span>
      <SelectField
        name={name}
        value={value}
        ariaLabel={label}
        onChange={(event) => setValue(event.target.value)}
        options={options}
      />
    </div>
  )
}
