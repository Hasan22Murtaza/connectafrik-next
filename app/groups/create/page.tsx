'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  BookOpen,
  Briefcase,
  Building2,
  Globe,
  Hand,
  Image as ImageIcon,
  Landmark,
  Loader2,
  Lock,
  Minus,
  Plus,
  Tag,
  Theater,
  Users,
  X,
} from '@/shared/icons'
import { useAuth } from '@/contexts/AuthContext'
import { useGroups } from '@/shared/hooks/useGroups'
import { useImageUpload } from '@/shared/hooks/useImageUpload'
import toast from 'react-hot-toast'

const CreateGroupPage: React.FC = () => {
  const router = useRouter()
  const { user } = useAuth()
  const { createGroup } = useGroups()
  const { uploadImage } = useImageUpload()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isSubmittingRef = useRef(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [uploadingBanner, setUploadingBanner] = useState(false)
  const [isBannerDragOver, setIsBannerDragOver] = useState(false)
  const [cropImageUrl, setCropImageUrl] = useState('')
  const [cropPosition, setCropPosition] = useState({ x: 50, y: 50 })
  const cropViewportRef = useRef<HTMLDivElement | null>(null)
  const cropImageRef = useRef<HTMLImageElement | null>(null)
  const cropDragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    position: { x: number; y: number }
  } | null>(null)
  const bannerFileInputRef = useRef<HTMLInputElement | null>(null)

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    category: 'community' as const,
    is_public: true,
    max_members: 100,
    location: '',
    country: '',
    avatar_url: '',
    banner_url: '',
  })

  const [goals, setGoals] = useState<string[]>([''])
  const [tags, setTags] = useState<string[]>([''])
  const [rules, setRules] = useState<string[]>(['Be respectful to all members'])
  // const [avatarPreview, setAvatarPreview] = useState<string>('')
  const [bannerPreview, setBannerPreview] = useState<string>('')

  useEffect(() => {
    if (!cropImageUrl) return
    return () => URL.revokeObjectURL(cropImageUrl)
  }, [cropImageUrl])

  const categories = [
    { value: 'community', label: 'Community', icon: Users },
    { value: 'politics', label: 'Politics', icon: Landmark },
    { value: 'culture', label: 'Culture', icon: Theater },
    { value: 'education', label: 'Education', icon: BookOpen },
    { value: 'business', label: 'Business', icon: Briefcase },
    { value: 'activism', label: 'Activism', icon: Hand },
    { value: 'development', label: 'Development', icon: Building2 },
  ]

  const countries = [
    'DZA', 'AGO', 'BEN', 'BWA', 'BFA', 'BDI', 'CMR', 'CPV', 'CAF', 'TCD',
    'COM', 'COG', 'COD', 'CIV', 'DJI', 'EGY', 'GNQ', 'ERI', 'ETH', 'GAB',
    'GMB', 'GHA', 'GIN', 'GNB', 'KEN', 'LSO', 'LBR', 'LBY', 'MDG', 'MWI',
    'MLI', 'MRT', 'MUS', 'MAR', 'MOZ', 'NAM', 'NER', 'NGA', 'RWA', 'STP',
    'SEN', 'SYC', 'SLE', 'SOM', 'ZAF', 'SSD', 'SDN', 'SWZ', 'TZA', 'TGO',
    'TUN', 'UGA', 'ZMB', 'ZWE'
  ]

  const handleInputChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  const handleArrayChange = (
    array: string[],
    setArray: React.Dispatch<React.SetStateAction<string[]>>,
    index: number,
    value: string
  ) => {
    const newArray = [...array]
    newArray[index] = value
    setArray(newArray)
  }

  const addArrayItem = (
    array: string[],
    setArray: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setArray([...array, ''])
  }

  const removeArrayItem = (
    array: string[],
    setArray: React.Dispatch<React.SetStateAction<string[]>>,
    index: number
  ) => {
    if (array.length > 1) {
      setArray(array.filter((_, i) => i !== index))
    }
  }

  // const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
  //   const file = e.target.files?.[0]
  //   if (!file) return

  //   if (!file.type.startsWith('image/')) {
  //     toast.error('Please select an image file')
  //     return
  //   }

  //   if (file.size > 5 * 1024 * 1024) {
  //     toast.error('Avatar must be less than 5MB')
  //     return
  //   }

  //   setUploadingAvatar(true)
  //   try {
  //     // Create preview
  //     const reader = new FileReader()
  //     reader.onload = (e) => {
  //       setAvatarPreview(e.target?.result as string)
  //     }
  //     reader.readAsDataURL(file)

  //     // Upload image
  //     const url = await uploadImage(file, 'groups')
  //     if (url) {
  //       setFormData(prev => ({ ...prev, avatar_url: url }))
  //       toast.success('Avatar uploaded successfully')
  //     }
  //   } catch (error) {
  //     toast.error('Failed to upload avatar')
  //   } finally {
  //     setUploadingAvatar(false)
  //   }
  // }

  const handleBannerFile = (file: File | undefined) => {
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file')
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      toast.error('Banner must be less than 10MB')
      return
    }

    setCropPosition({ x: 50, y: 50 })
    setCropImageUrl(URL.createObjectURL(file))
  }

  const handleBannerFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    handleBannerFile(event.target.files?.[0])
    event.target.value = ''
  }

  const handleBannerDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsBannerDragOver(false)
    const file = event.dataTransfer.files[0]
    if (!file) {
      toast.error('Drop an image file to upload')
      return
    }
    handleBannerFile(file)
  }

  const startCropDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!cropImageRef.current || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    cropDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      position: cropPosition,
    }
  }

  const moveCropImage = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = cropDragRef.current
    const image = cropImageRef.current
    const viewport = cropViewportRef.current
    if (!drag || drag.pointerId !== event.pointerId || !image || !viewport) return

    const { width, height } = viewport.getBoundingClientRect()
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
    const overflowX = image.naturalWidth * scale - width
    const overflowY = image.naturalHeight * scale - height
    const nextX = overflowX
      ? drag.position.x - ((event.clientX - drag.startX) / overflowX) * 100
      : 50
    const nextY = overflowY
      ? drag.position.y - ((event.clientY - drag.startY) / overflowY) * 100
      : 50

    setCropPosition({
      x: Math.max(0, Math.min(100, nextX)),
      y: Math.max(0, Math.min(100, nextY)),
    })
  }

  const finishCropDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (cropDragRef.current?.pointerId === event.pointerId) {
      cropDragRef.current = null
    }
  }

  const cropAndUploadBanner = async () => {
    const image = cropImageRef.current
    const viewport = cropViewportRef.current
    if (!image || !viewport || !image.naturalWidth) {
      toast.error('The selected image could not be loaded')
      return
    }

    const { width, height } = viewport.getBoundingClientRect()
    if (!width || !height) {
      toast.error('The crop area is not available')
      return
    }

    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
    const sourceWidth = width / scale
    const sourceHeight = height / scale
    const sourceX = (image.naturalWidth - sourceWidth) * (cropPosition.x / 100)
    const sourceY = (image.naturalHeight - sourceHeight) * (cropPosition.y / 100)
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 400
    const context = canvas.getContext('2d')

    if (!context) {
      toast.error('Could not prepare the cropped image')
      return
    }

    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      canvas.width,
      canvas.height
    )

    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result)
            else reject(new Error('Could not create cropped image'))
          },
          'image/jpeg',
          0.9
        )
      })
      const croppedFile = new File([blob], 'group-banner.jpg', {
        type: 'image/jpeg',
        lastModified: Date.now(),
      })

      setUploadingBanner(true)
      const url = await uploadImage(croppedFile, 'groups')
      if (!url) return

      setBannerPreview(canvas.toDataURL('image/jpeg', 0.9))
      setFormData(prev => ({ ...prev, banner_url: url }))
      setCropImageUrl('')
      toast.success('Banner uploaded successfully')
    } catch (error) {
      console.error('Failed to crop or upload group banner:', error)
      toast.error('Failed to upload banner')
    } finally {
      setUploadingBanner(false)
    }
  }

  // const removeAvatar = () => {
  //   setFormData(prev => ({ ...prev, avatar_url: '' }))
  //   setAvatarPreview('')
  // }

  const removeBanner = () => {
    setFormData(prev => ({ ...prev, banner_url: '' }))
    setBannerPreview('')
  }

  const cancelBannerCrop = () => {
    setCropImageUrl('')
    cropDragRef.current = null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmittingRef.current) return

    if (!user) {
      toast.error('You must be logged in to create a group')
      router.push('/signin')
      return
    }

    // Validation
    if (!formData.name.trim()) {
      toast.error('Group name is required')
      return
    }

    if (!formData.description.trim()) {
      toast.error('Group description is required')
      return
    }

    const filteredGoals = goals.filter(goal => goal.trim())
    if (filteredGoals.length === 0) {
      toast.error('At least one goal is required')
      return
    }

    isSubmittingRef.current = true
    setIsSubmitting(true)

    try {
      const groupData = {
        ...formData,
        goals: filteredGoals,
        tags: tags.filter(tag => tag.trim()),
        rules: rules.filter(rule => rule.trim()),
      }

      const newGroup = await createGroup(groupData)

      toast.success('Group created successfully!')
      router.push(`/groups/${newGroup.id}`)

    } catch (error) {
      // Error handling is done in the hook
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
    }
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-500 mb-4">You must be logged in to create a group</p>
          <button onClick={() => router.push('/signin')} className="btn-primary">
            Sign In
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen ">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.back()}
              className="p-2 hover:bg-gray-100 rounded-full transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl font-bold text-gray-900">Create New Group</h1>
          </div>
        </div>
      </div>

      {cropImageUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-banner-crop-title"
            className="w-full max-w-3xl rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id="group-banner-crop-title" className="text-lg font-semibold text-gray-900">
                  Crop banner image
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  Drag the image to choose what appears in your group banner.
                </p>
              </div>
              <button
                type="button"
                onClick={cancelBannerCrop}
                disabled={uploadingBanner}
                className="rounded-full p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                aria-label="Cancel banner crop"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              ref={cropViewportRef}
              className="relative aspect-[3/1] w-full touch-none overflow-hidden rounded-xl bg-gray-100 cursor-grab active:cursor-grabbing"
              onPointerDown={startCropDrag}
              onPointerMove={moveCropImage}
              onPointerUp={finishCropDrag}
              onPointerCancel={finishCropDrag}
            >
              <img
                ref={cropImageRef}
                src={cropImageUrl}
                alt="Banner crop preview"
                draggable={false}
                onError={() => toast.error('Could not load this image. Choose a different file.')}
                className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
                style={{ objectPosition: `${cropPosition.x}% ${cropPosition.y}%` }}
              />
            </div>

            <div className="mt-5 flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button
                type="button"
                onClick={cancelBannerCrop}
                disabled={uploadingBanner}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={cropAndUploadBanner}
                disabled={uploadingBanner}
                className="btn-primary flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {uploadingBanner && <Loader2 className="h-4 w-4 animate-spin" />}
                {uploadingBanner ? 'Uploading...' : 'Crop and upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Form */}
      <div className="max-w-4xl mx-auto px-4 py-8">
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Avatar and Banner */}
          <div className="card space-y-6">
            <h3 className="text-lg font-medium text-gray-900">Group Images</h3>

            {/* Banner */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Banner Image (Optional)
              </label>
              <div
                className={`relative rounded-lg transition-colors ${
                  isBannerDragOver ? 'ring-2 ring-primary-500 ring-offset-2' : ''
                }`}
                onDragOver={(event) => {
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'copy'
                  setIsBannerDragOver(true)
                }}
                onDragEnter={(event) => {
                  event.preventDefault()
                  setIsBannerDragOver(true)
                }}
                onDragLeave={(event) => {
                  if (
                    event.relatedTarget instanceof Node &&
                    event.currentTarget.contains(event.relatedTarget)
                  ) {
                    return
                  }
                  setIsBannerDragOver(false)
                }}
                onDrop={handleBannerDrop}
              >
                {bannerPreview || formData.banner_url ? (
                  <div className="relative w-full h-48 rounded-lg overflow-hidden border-2 border-gray-200">
                    <img
                      src={bannerPreview || formData.banner_url}
                      alt="Banner preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={removeBanner}
                      className="absolute top-2 right-2 p-2 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                      aria-label="Remove banner image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => bannerFileInputRef.current?.click()}
                      className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-2 text-sm font-medium text-white hover:bg-black/80 transition-colors"
                      disabled={uploadingBanner}
                    >
                      Change banner
                    </button>
                  </div>
                ) : (
                  <label
                    htmlFor="group-banner-file"
                    className="flex flex-col items-center justify-center w-full h-48 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-primary-500 transition-colors"
                  >
                    <ImageIcon className="w-12 h-12 text-gray-400 mb-2" />
                    <span className="text-sm text-gray-600">
                      Drag and drop an image here, or click to upload
                    </span>
                    <span className="text-xs text-gray-500 mt-1">Recommended: 1200x400px</span>
                  </label>
                )}
                <input
                  ref={bannerFileInputRef}
                  id="group-banner-file"
                  type="file"
                  accept="image/*"
                  onChange={handleBannerFileInput}
                  className="hidden"
                  disabled={uploadingBanner}
                />
                {uploadingBanner && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-lg">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white"></div>
                  </div>
                )}
              </div>
            </div>

            {/* Avatar */}
            {/* <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Avatar Image (Optional)
              </label>
              <div className="flex items-center gap-4">
                {avatarPreview || formData.avatar_url ? (
                  <div className="relative">
                    <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-gray-200">
                      <img
                        src={avatarPreview || formData.avatar_url}
                        alt="Avatar preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={removeAvatar}
                      className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full hover:bg-red-600 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center w-24 h-24 border-2 border-dashed border-gray-300 rounded-full cursor-pointer hover:border-primary-500 transition-colors">
                    <Upload className="w-6 h-6 text-gray-400" />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                      disabled={uploadingAvatar}
                    />
                  </label>
                )}
                <div className="flex-1">
                  <p className="text-sm text-gray-600">Upload a group avatar</p>
                  <p className="text-xs text-gray-500 mt-1">Recommended: 400x400px, square image</p>
                </div>
              </div>
            </div> */}
          </div>

          {/* Basic Info */}
          <div className="card space-y-4">
            <h3 className="text-lg font-medium text-gray-900">Basic Information</h3>

            {/* Group Name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Group Name *
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => handleInputChange('name', e.target.value)}
                className="input-field !bg-transparent"
                placeholder="Enter a descriptive name for your group"
                maxLength={100}
                required
              />
              <div className="text-right text-sm text-gray-500 mt-1">
                {formData.name.length}/100
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description *
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                className="input-field !bg-transparent min-h-[100px] resize-none"
                placeholder="Describe what your group is about, its mission, and what members can expect"
                maxLength={1000}
                required
              />
              <div className="text-right text-sm text-gray-500 mt-1">
                {formData.description.length}/1000
              </div>
            </div>

            {/* Category */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                Category *
              </label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {categories.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => handleInputChange('category', value)}
                    className={`flex items-center space-x-2 p-2 rounded-lg border-2 transition-all duration-200 ${formData.category === value
                        ? 'border-orange-400 bg-primary-200 text-orange-900'
                        : 'border-gray-200 bg-transparent text-gray-600 hover:border-orange-400 hover:text-orange-900 hover:bg-primary-200'
                      }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden />
                    <span className="text-sm font-medium">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Goals */}
          <div className="card space-y-4">
            <h3 className="text-lg font-medium text-gray-900">Group Goals *</h3>
            <p className="text-sm text-gray-600">
              What does your group aim to achieve? List your main objectives.
            </p>

            {goals.map((goal, index) => (
              <div key={index} className="flex items-center space-x-2">
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => handleArrayChange(goals, setGoals, index, e.target.value)}
                  className="input-field !bg-transparent flex-1"
                  placeholder={`Goal ${index + 1}`}
                  maxLength={200}
                />
                {goals.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeArrayItem(goals, setGoals, index)}
                    className="p-2 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                )}
                {index === goals.length - 1 && (
                  <button
                    type="button"
                    onClick={() => addArrayItem(goals, setGoals)}
                    className="p-2 text-green-500 hover:bg-green-50 rounded"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Settings */}
          <div className="card space-y-4">
            <h3 className="text-lg font-medium text-gray-900">Group Settings</h3>

            {/* Privacy */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                Privacy
              </label>
              <div className="overflow-hidden ">
                <label
                  className={`flex min-h-11 cursor-pointer rounded-lg items-center justify-between gap-4 px-4 py-3.5 transition-colors duration-200 sm:px-5 ${
                    formData.is_public ? 'bg-surface-secondary' : 'hover:bg-surface-hover'
                  }`}
                >
                  <input
                    type="radio"
                    name="privacy"
                    checked={formData.is_public}
                    onChange={() => handleInputChange('is_public', true)}
                    className="sr-only"
                  />
                  <div className="flex min-w-0 items-start gap-3">
                    <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] transition-colors duration-200 ${formData.is_public ? 'bg-surface-tertiary text-content' : 'bg-surface-secondary text-content-secondary'}`}>
                      <Globe className="h-[18px] w-[18px]" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium">Public</div>
                      <p className="mt-0.5 text-sm leading-5 text-content-secondary">Anyone can find and join this group</p>
                    </div>
                  </div>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200 ${formData.is_public ? 'border-primary' : 'border-border-strong'}`} aria-hidden>
                    <span className={`h-2.5 w-2.5 rounded-full bg-primary transition-transform duration-200 ${formData.is_public ? 'scale-100' : 'scale-0'}`} />
                  </span>
                </label>
                <label
                  className={`flex min-h-11 cursor-pointer rounded-lg items-center justify-between gap-4 px-4 py-3.5 transition-colors duration-200 sm:px-5 ${
                    !formData.is_public ? 'bg-surface-secondary' : 'hover:bg-surface-hover'
                  }`}
                >
                  <input
                    type="radio"
                    name="privacy"
                    checked={!formData.is_public}
                    onChange={() => handleInputChange('is_public', false)}
                    className="sr-only"
                  />
                  <div className="flex min-w-0 items-start gap-3">
                    <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] transition-colors duration-200 ${!formData.is_public ? 'bg-surface-tertiary text-content' : 'bg-surface-secondary text-content-secondary'}`}>
                      <Lock className="h-[18px] w-[18px]" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <div className={`text-[15px] font-medium ${!formData.is_public ? 'text-primary' : 'text-content'}`}>Private</div>
                      <p className="mt-0.5 text-sm leading-5 text-content-secondary">People request to join; co-admins and admins approve members</p>
                    </div>
                  </div>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200 ${!formData.is_public ? 'border-primary' : 'border-border-strong'}`} aria-hidden>
                    <span className={`h-2.5 w-2.5 rounded-full bg-primary transition-transform duration-200 ${!formData.is_public ? 'scale-100' : 'scale-0'}`} />
                  </span>
                </label>
              </div>
            </div>

            {/* Max Members */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Maximum Members
              </label>
              <div className="relative w-full">
                <select
                  value={formData.max_members}
                  onChange={(e) =>
                    handleInputChange("max_members", parseInt(e.target.value))
                  }
                  className="input-field !bg-transparent appearance-none pr-10"
                >
                  <option value={50}>50 members</option>
                  <option value={100}>100 members</option>
                  <option value={250}>250 members</option>
                  <option value={500}>500 members</option>
                  <option value={1000}>1000 members</option>
                  <option value={5000}>5000 members</option>
                </select>

                <svg
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m19 9-7 7-7-7"
                  />
                </svg>
              </div>
            </div>

            {/* Location */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Location (Optional)
                </label>
                <input
                  type="text"
                  value={formData.location}
                  onChange={(e) => handleInputChange('location', e.target.value)}
                  className="input-field !bg-transparent"
                  placeholder="City, Region"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Country (Optional)
                </label>
                <div className='relative w-full'>
                <select
                  value={formData.country}
                  onChange={(e) => handleInputChange('country', e.target.value)}
                  className="input-field !bg-transparent appearance-none"
                >
                  <option value="">Select Country</option>
                  {countries.map(country => (
                    <option key={country} value={country}>{country}</option>
                  ))}
                </select>

                
                   <svg
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m19 9-7 7-7-7"
                  />
                </svg> 
                </div>
              </div>
            </div>
          </div>

          {/* Tags */}
          <div className="card space-y-4">
            <h3 className="text-lg font-medium text-gray-900">Tags (Optional)</h3>
            <p className="text-sm text-gray-600">
              Help people discover your group with relevant tags.
            </p>

            {tags.map((tag, index) => (
              <div key={index} className="flex items-center space-x-2">
                <Tag className="w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={tag}
                  onChange={(e) => handleArrayChange(tags, setTags, index, e.target.value)}
                  className="input-field !bg-transparent flex-1"
                  placeholder={`Tag ${index + 1}`}
                  maxLength={50}
                />
                {tags.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeArrayItem(tags, setTags, index)}
                    className="p-2 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                )}
                {index === tags.length - 1 && (
                  <button
                    type="button"
                    onClick={() => addArrayItem(tags, setTags)}
                    className="p-2 text-green-500 hover:bg-green-50 rounded"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Rules */}
          <div className="card space-y-4">
            <h3 className="text-lg font-medium text-gray-900">Group Rules</h3>
            <p className="text-sm text-gray-600">
              Set clear guidelines for group behavior and participation.
            </p>

            {rules.map((rule, index) => (
              <div key={index} className="flex items-start space-x-2">
                <span className="text-sm text-gray-500 mt-3 min-w-6">{index + 1}.</span>
                <input
                  type="text"
                  value={rule}
                  onChange={(e) => handleArrayChange(rules, setRules, index, e.target.value)}
                  className="input-field !bg-transparent flex-1"
                  placeholder={`Rule ${index + 1}`}
                  maxLength={200}
                />
                {rules.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeArrayItem(rules, setRules, index)}
                    className="p-2 text-red-500 hover:bg-red-50 rounded mt-1"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                )}
                {index === rules.length - 1 && (
                  <button
                    type="button"
                    onClick={() => addArrayItem(rules, setRules)}
                    className="p-2 text-green-500 hover:bg-green-50 rounded mt-1"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end space-x-3 pt-6 border-t border-gray-200">
            <button
              type="button"
              onClick={() => router.back()}
              className="btn-secondary"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary flex items-center space-x-2"
              disabled={isSubmitting || uploadingAvatar || uploadingBanner}
            >
              <Users className="w-4 h-4" />
              <span>{isSubmitting ? 'Creating...' : 'Create Group'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CreateGroupPage

