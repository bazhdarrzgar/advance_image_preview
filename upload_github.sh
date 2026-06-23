#!/bin/bash

# Ask the user for the commit message
echo -n "Enter the commit message: "
read commit_message

# Check if the commit message is empty
if [ -z "$commit_message" ]; then
  echo "Commit message cannot be empty. Aborting."
  exit 1
fi

# Initialize git if it hasn't been initialized
if [ ! -d ".git" ]; then
  git init
  git branch -M main
fi

# Add the remote if it doesn't exist
git remote get-url origin > /dev/null 2>&1
if [ $? -ne 0 ]; then
  git remote add origin https://github.com/bazhdarrzgar/advance_image_preview.git
fi

# Add all files to staging
git add .

# Commit with the provided message
git commit -m "$commit_message"

# Push to the main branch
git push -u origin main

echo "Successfully uploaded to GitHub!"
